// SPDX-License-Identifier: GPL-2.0-only
/* FTTR diagnostic mailbox. Caller serializes access with agent->lock. */
#include <linux/errno.h>
#include <linux/kernel.h>
#include <linux/string.h>
#include <linux/unaligned.h>

#include "fttr_mailbox.h"

void fttr_mailbox_reset(struct fttr_mailbox *m)
{
	memzero_explicit(m, sizeof(*m));
}

bool fttr_mailbox_expire_lease(struct fttr_mailbox *m, bool *enabled,
			       u64 *epoch, u64 last_poll, u64 now)
{
	if (!*enabled || now < last_poll || now - last_poll < FTTR_LEASE_SECONDS)
		return false;
	*enabled = false;
	fttr_mailbox_reset(m);
	(*epoch)++;
	return true;
}

/* Each successful transaction phase gets 60 seconds; GET does not renew it. */
void fttr_mailbox_touch(struct fttr_mailbox *m, u64 now)
{
	m->last_activity = now;
}

bool fttr_mailbox_expire(struct fttr_mailbox *m, u64 now)
{
	u32 id;

	if (m->state == FTTR_IDLE || now < m->last_activity ||
	    now - m->last_activity < 60)
		return false;
	id = m->id;
	fttr_mailbox_reset(m);
	m->last_released_id = id;
	return true;
}

int fttr_mailbox_command(struct fttr_mailbox *m, const u8 *cmd)
{
	u32 id = get_unaligned_be32(cmd + 1);
	u16 value = get_unaligned_be16(cmd + 5);
	u8 len = cmd[7];

	if (!id)
		return -EINVAL;
	switch (cmd[0]) {
	case 1: /* BEGIN */
		if (value > FTTR_MAX_MESSAGE)
			return -EINVAL;
		if (m->state == FTTR_IDLE) {
			if (id == m->last_released_id)
				return -EALREADY;
			m->id = id;
			m->expected = value;
			m->state = value ? FTTR_RECEIVING : FTTR_READY;
			return 0;
		}
		if (id != m->id)
			return -EBUSY;
		return value == m->expected ? 0 : -EALREADY;
	case 2: /* APPEND */
		if (!len || len > FTTR_MAX_FRAGMENT || value > m->expected ||
		    len > m->expected - value)
			return -EINVAL;
		if (m->state == FTTR_IDLE || id != m->id)
			return -EALREADY;
		if (value < m->received) {
			if (len > m->received - value ||
			    memcmp(m->request + value, cmd + 8, len))
				return -EALREADY;
			return 0;
		}
		if (m->state != FTTR_RECEIVING || value != m->received)
			return -EBUSY;
		memcpy(m->request + value, cmd + 8, len);
		m->received += len;
		if (m->received == m->expected)
			m->state = FTTR_READY;
		return 0;
	case 3: /* SELECT */
		if (id != m->id)
			return -EALREADY;
		if (m->state != FTTR_COMPLETE)
			return -EBUSY;
		if (value > m->result_len)
			return -EINVAL;
		m->selected_offset = value;
		return 0;
	case 4: /* RELEASE */
		if (m->state == FTTR_IDLE && id == m->last_released_id)
			return 0;
		if (id != m->id)
			return -EALREADY;
		if (m->state != FTTR_COMPLETE)
			return -EBUSY;
		fttr_mailbox_reset(m);
		m->last_released_id = id;
		return 0;
	default:
		return -EINVAL;
	}
}

void fttr_mailbox_status(const struct fttr_mailbox *m, u8 *status)
{
	size_t n = 0;

	memset(status, 0, FTTR_STATUS_SIZE);
	memcpy(status, "FTUC", 4);
	status[4] = 1;
	status[5] = m->state;
	status[6] = m->result_code;
	put_unaligned_be32(m->id, status + 7);
	put_unaligned_be16(m->received, status + 11);
	put_unaligned_be16(m->result_len, status + 13);
	put_unaligned_be16(m->selected_offset, status + 15);
	if (m->state == FTTR_COMPLETE) {
		n = min_t(size_t, m->result_len - m->selected_offset,
			  FTTR_STATUS_DATA_SIZE);
		memcpy(status + 18, m->result + m->selected_offset, n);
	}
	status[17] = n;
}

int fttr_mailbox_take(struct fttr_mailbox *m, u32 *id, u8 *data,
		      size_t capacity, size_t *len)
{
	if (!id || !len || (m->expected && !data))
		return -EINVAL;
	if (m->state != FTTR_READY)
		return -EBUSY;
	if (capacity < m->expected)
		return -EMSGSIZE;
	if (m->expected)
		memcpy(data, m->request, m->expected);
	*id = m->id;
	*len = m->expected;
	m->state = FTTR_PROCESSING;
	return 0;
}

int fttr_mailbox_finish(struct fttr_mailbox *m, u32 id, u8 code,
			const u8 *data, size_t len)
{
	if (len > FTTR_MAX_MESSAGE || (len && !data))
		return -EINVAL;
	if (!id || id != m->id)
		return -EALREADY;
	if (m->state == FTTR_COMPLETE)
		return m->result_code == code && m->result_len == len &&
		       (!len || !memcmp(m->result, data, len)) ? 0 : -EALREADY;
	if (m->state != FTTR_PROCESSING)
		return -EBUSY;
	if (len)
		memcpy(m->result, data, len);
	m->result_len = len;
	m->result_code = code;
	m->state = FTTR_COMPLETE;
	return 0;
}

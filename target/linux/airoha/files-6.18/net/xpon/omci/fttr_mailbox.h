/* SPDX-License-Identifier: GPL-2.0-only */
#ifndef _XPON_OMCI_FTTR_MAILBOX_H
#define _XPON_OMCI_FTTR_MAILBOX_H

#include <linux/types.h>

#define FTTR_ME_CLASS 0xff98
#define FTTR_ME_INSTANCE 0
#define FTTR_COMMAND_MASK 0x8000
#define FTTR_STATUS_MASK 0x4000
#define FTTR_COMMAND_SIZE 30
#define FTTR_STATUS_SIZE 29
#define FTTR_MAX_MESSAGE 256
#define FTTR_MAX_FRAGMENT 20
#define FTTR_STATUS_DATA_SIZE 11
#define FTTR_LEASE_SECONDS 120

enum fttr_mailbox_state {
	FTTR_IDLE, FTTR_RECEIVING, FTTR_READY, FTTR_PROCESSING, FTTR_COMPLETE,
};

/* All mailbox functions require the owning OMCI agent mutex. */
struct fttr_mailbox {
	u64 last_activity;
	u32 id;
	u32 last_released_id;
	u16 expected;
	u16 received;
	u16 result_len;
	u16 selected_offset;
	u8 state;
	u8 result_code;
	u8 request[FTTR_MAX_MESSAGE];
	u8 result[FTTR_MAX_MESSAGE];
};

void fttr_mailbox_reset(struct fttr_mailbox *m);
void fttr_mailbox_touch(struct fttr_mailbox *m, u64 now);
bool fttr_mailbox_expire(struct fttr_mailbox *m, u64 now);
bool fttr_mailbox_expire_lease(struct fttr_mailbox *m, bool *enabled,
			       u64 *epoch, u64 last_poll, u64 now);
int fttr_mailbox_command(struct fttr_mailbox *m, const u8 *command);
void fttr_mailbox_status(const struct fttr_mailbox *m, u8 *status);
int fttr_mailbox_take(struct fttr_mailbox *m, u32 *id, u8 *data,
		      size_t capacity, size_t *len);
int fttr_mailbox_finish(struct fttr_mailbox *m, u32 id, u8 code,
			const u8 *data, size_t len);

#endif

/* SPDX-License-Identifier: GPL-2.0-only */
/* Included by sysfs.c; all mailbox access is serialized by agent->lock. */
#include <linux/unaligned.h>
#include <linux/timekeeping.h>

static ssize_t fttr_enable_show(struct device *dev, struct device_attribute *attr,
				char *buf)
{
	struct omci_agent *a = &omci_dev_from_dev(dev)->agent;
	bool enabled;

	mutex_lock(&a->lock);
	fttr_mailbox_expire_lease(&a->fttr, &a->fttr_enabled, &a->fttr_epoch,
				  a->fttr_last_poll, ktime_get_boottime_seconds());
	enabled = a->fttr_enabled;
	mutex_unlock(&a->lock);
	return sysfs_emit(buf, "%u\n", enabled);
}

static ssize_t fttr_enable_store(struct device *dev, struct device_attribute *attr,
				 const char *buf, size_t count)
{
	struct omci_agent *a = &omci_dev_from_dev(dev)->agent;
	bool enabled;
	int ret = kstrtobool(buf, &enabled);

	if (ret)
		return ret;
	mutex_lock(&a->lock);
	a->fttr_enabled = enabled;
	a->fttr_last_poll = ktime_get_boottime_seconds();
	fttr_mailbox_reset(&a->fttr);
	a->fttr_epoch++;
	mutex_unlock(&a->lock);
	return count;
}
static DEVICE_ATTR_RW(fttr_enable);

/* One read claims a request: epoch(8), id(4), length(2), payload, in hex. */
static ssize_t fttr_request_show(struct device *dev, struct device_attribute *attr,
				 char *buf)
{
	struct omci_agent *a = &omci_dev_from_dev(dev)->agent;
	u8 data[FTTR_MAX_MESSAGE];
	size_t len, i, pos;
	u32 id;
	u64 epoch, now;
	int ret;

	mutex_lock(&a->lock);
	now = ktime_get_boottime_seconds();
	fttr_mailbox_expire_lease(&a->fttr, &a->fttr_enabled, &a->fttr_epoch,
				  a->fttr_last_poll, now);
	/* Even an empty poll proves that the user-space service is alive. */
	if (a->fttr_enabled)
		a->fttr_last_poll = now;
	if (fttr_mailbox_expire(&a->fttr, now))
		a->fttr_epoch++;
	ret = a->fttr_enabled ? fttr_mailbox_take(&a->fttr, &id, data,
						  sizeof(data), &len) : -EACCES;
	if (!ret)
		fttr_mailbox_touch(&a->fttr, now);
	epoch = a->fttr_epoch;
	mutex_unlock(&a->lock);
	if (ret)
		return ret;
	pos = sysfs_emit(buf, "%016llx%08x%04zx", (unsigned long long)epoch, id, len);
	for (i = 0; i < len; i++)
		pos += sysfs_emit_at(buf, pos, "%02x", data[i]);
	pos += sysfs_emit_at(buf, pos, "\n");
	memzero_explicit(data, sizeof(data));
	return pos;
}
static DEVICE_ATTR(fttr_request, 0400, fttr_request_show, NULL);

/* Response: epoch(8), id(4), code(1), length(2), payload, in hex. */
static ssize_t fttr_response_store(struct device *dev, struct device_attribute *attr,
				   const char *buf, size_t count)
{
	struct omci_agent *a = &omci_dev_from_dev(dev)->agent;
	u8 data[15 + FTTR_MAX_MESSAGE];
	size_t chars = count, len;
	u64 epoch, now;
	u32 id;
	int ret;

	if (chars && buf[chars - 1] == '\n')
		chars--;
	if ((chars & 1) || chars < 30 || chars > sizeof(data) * 2)
		return -EINVAL;
	if (hex2bin(data, buf, chars / 2)) {
		ret = -EINVAL;
		goto out;
	}
	epoch = get_unaligned_be64(data);
	id = get_unaligned_be32(data + 8);
	len = get_unaligned_be16(data + 13);
	if (len != chars / 2 - 15) {
		ret = -EINVAL;
		goto out;
	}
	mutex_lock(&a->lock);
	now = ktime_get_boottime_seconds();
	fttr_mailbox_expire_lease(&a->fttr, &a->fttr_enabled, &a->fttr_epoch,
				  a->fttr_last_poll, now);
	if (fttr_mailbox_expire(&a->fttr, now))
		a->fttr_epoch++;
	ret = !a->fttr_enabled ? -EACCES : epoch != a->fttr_epoch ? -ESTALE :
		fttr_mailbox_finish(&a->fttr, id, data[12], data + 15, len);
	if (!ret)
		fttr_mailbox_touch(&a->fttr, now);
	mutex_unlock(&a->lock);
out:
	memzero_explicit(data, sizeof(data));
	return ret ? ret : count;
}
static DEVICE_ATTR(fttr_response, 0200, NULL, fttr_response_store);

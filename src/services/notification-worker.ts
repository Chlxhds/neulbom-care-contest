import type { Prisma } from "@prisma/client";
import { db } from "@/lib/db";
import { DAY, HOUR } from "@/lib/time";
import type { NhnAlimtalkProvider } from "./alimtalk-provider";

const workStatuses = ["PENDING", "SENDING", "ACCEPTED"] as const;
const leaseMs = 45_000;
const checkMs = 30_000;
const maxQueueAge = HOUR * 2;
const maxResultAge = DAY;

export async function dispatchAlimtalk(provider: NhnAlimtalkProvider) {
  const now = new Date();
  const jobs = await db.notificationLog.findMany({
    where: { provider: provider.outboxProvider, status: { in: [...workStatuses] }, nextCheckAt: { lte: now } },
    orderBy: [{ nextCheckAt: "asc" }, { id: "asc" }],
    take: 10,
    include: { reservation: { select: { guardianPhone: true } } },
  });

  // Processing a small batch concurrently keeps its leases shorter than the request timeout.
  const handled = await Promise.all(jobs.map(async job => {
    const claimedAt = new Date();
    const lease = new Date(claimedAt.getTime() + leaseMs);
    const wasPending = job.status === "PENDING";
    const claim = await db.notificationLog.updateMany({
      where: { id: job.id, status: job.status, nextCheckAt: job.nextCheckAt },
      data: { nextCheckAt: lease, ...(wasPending ? { status: "SENDING", attemptedAt: claimedAt } : {}) },
    });
    if (!claim.count) return 0;
    const finish = async (data: Prisma.NotificationLogUpdateManyMutationInput) => {
      await db.notificationLog.updateMany({
        where: { id: job.id, nextCheckAt: lease },
        data: { nextCheckAt: new Date(Date.now() + checkMs), ...data },
      });
      return 1;
    };

    if (wasPending) {
      if (now.getTime() - job.createdAt.getTime() > maxQueueAge) {
        return finish({
          status: "SKIPPED",
          lastErrorCode: "QUEUE_EXPIRED",
        });
      }
      const result = await provider.send(job.id, job.type, job.reservation.guardianPhone);
      if (result.kind === "accepted") {
        return finish({
          status: "ACCEPTED", providerRequestId: result.ticket.requestId,
          providerRecipientSeq: result.ticket.recipientSeq, lastErrorCode: null,
        });
      }
      return finish({
        status: result.errorCode === "RECIPIENT_NOT_ALLOWED" ? "SKIPPED" : result.kind === "rejected" ? "FAILED" : "SENDING",
        lastErrorCode: result.errorCode,
      });
    }

    // A claimed item may have been sent before the app crashed or the response timed out.
    // Search the provider using the original grouping key without sending the message again.
    const attemptedAt = job.attemptedAt ?? job.createdAt;
    if (now.getTime() - attemptedAt.getTime() > maxResultAge) {
      return finish({ status: "NEEDS_REVIEW", lastErrorCode: job.lastErrorCode ?? "DELIVERY_UNCONFIRMED" });
    }
    try {
      const result = job.providerRequestId && job.providerRecipientSeq !== null
        ? await provider.delivery({ requestId: job.providerRequestId, recipientSeq: job.providerRecipientSeq })
        : await provider.findRequest(job.id, attemptedAt, now);
      if (!result) return finish({ lastErrorCode: job.lastErrorCode ?? "REQUEST_UNCONFIRMED" });
      return finish({
        status: result.status, providerRequestId: result.ticket.requestId,
        providerRecipientSeq: result.ticket.recipientSeq, lastErrorCode: result.errorCode ?? null,
        deliveredAt: result.status === "SENT" ? new Date() : null,
      });
    } catch {
      return finish({ lastErrorCode: "NHN_LOOKUP_FAILED" });
    }
  }));
  return handled.reduce<number>((total, count) => total + count, 0);
}


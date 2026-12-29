import type { Prisma } from "@prisma/client";
import { AppError } from "@/lib/errors";

export async function assertNoConfirmation(tx: Prisma.TransactionClient, id: string) {
  const order = await tx.tossOrder.findFirst({ where: { reservationId: id, state: "CONFIRMING" }, select: { id: true } });
  if (order) throw new AppError(409, "PAYMENT_BUSY", "결제 확인이 진행 중입니다. 결제 결과 화면에서 확인을 마쳐 주세요.");
}

export async function assertPaymentIdle(tx: Prisma.TransactionClient, id: string) {
  await assertNoConfirmation(tx, id);
  if (await tx.tossRefund.findUnique({ where: { reservationId: id }, select: { reservationId: true } })) {
    throw new AppError(409, "REFUND_BUSY", "환불 확인이 진행 중입니다. 처음 요청한 화면에서 다시 확인해 주세요.");
  }
}

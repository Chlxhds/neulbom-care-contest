import "dotenv/config";
import { setTimeout } from "node:timers/promises";
import { atomic, db } from "../src/lib/db";
import { addDays, HOUR } from "../src/lib/time";

async function purge() {
  const now = new Date();
  let removed = 0;
  for (;;) {
    const count = await atomic(async tx => {
      const expired = await tx.reservation.findMany({
        where: { sensitiveExpiresAt: { lte: now }, sensitivePurgedAt: null }, select: { id: true }, take: 100,
      });
      const ids = expired.map(row => row.id);
      if (!ids.length) return 0;
      const reservationId = { in: ids };
      await tx.timelineEvent.updateMany({ where: { reservationId }, data: { note: null } });
      await tx.companionReport.updateMany({ where: { reservationId }, data: {
        summaryText: null, nextAppointmentNote: null, pharmacyNote: null, safetyCheckNote: null, guardrailWarnings: [],
      } });
      await tx.reservation.updateMany({ where: { id: reservationId }, data: {
        memo: null, wheelchairNeeded: false, fastingCheckNeeded: false, sensitivePurgedAt: now,
      } });
      return ids.length;
    });
    removed += count;
    if (count < 100) break;
  }
  const [files, shares] = await Promise.all([
    db.reservationAttachment.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.guardianShare.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.session.deleteMany({ where: { expiresAt: { lte: now } } }),
    db.otpChallenge.deleteMany({ where: { lastSentAt: { lte: addDays(now, -1) } } }),
  ]);
  console.log("만료 요청·리포트 " + removed + "건, 안내 사진 " + files.count + "건, 공유 링크 " + shares.count + "건 정리");
}

async function main() {
  const watch = process.argv.includes("--watch");
  do {
    try {
      await purge();
    } catch {
      console.error("만료 데이터 정리에 실패했습니다. 데이터베이스 연결을 확인해 주세요.");
      if (!watch) { process.exitCode = 1; return; }
    }
    if (watch) await setTimeout(HOUR);
  } while (watch);
}

void main().finally(() => db.$disconnect());

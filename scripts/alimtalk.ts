import "dotenv/config";
import { setTimeout } from "node:timers/promises";
import { db } from "../src/lib/db";
import { NhnAlimtalkProvider, readAlimtalkConfig } from "../src/services/alimtalk-provider";
import { dispatchAlimtalk } from "../src/services/notification-worker";

async function main() {
  const config = readAlimtalkConfig();
  if (!config) {
    console.error("알림톡 작업을 실행하려면 NOTIFICATION_PROVIDER=kakao, NHN Cloud 키, 승인 템플릿과 수신 정책을 설정해 주세요.");
    process.exitCode = 1;
    return;
  }
  const provider = new NhnAlimtalkProvider(config);
  const watch = process.argv.includes("--watch");
  do {
    try {
      const count = await dispatchAlimtalk(provider);
      if (!watch || count > 0) console.log("알림톡 큐 처리 건수", count);
    } catch {
      console.error("알림톡 큐를 확인할 수 없습니다. DB 연결과 마이그레이션을 확인해 주세요.");
      if (!watch) { process.exitCode = 1; return; }
    }
    if (watch) await setTimeout(5_000);
  } while (watch);
}

void main().finally(() => db.$disconnect());


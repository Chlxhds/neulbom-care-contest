import "dotenv/config";
import { randomBytes } from "node:crypto";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { setTimeout } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";
import { db } from "../src/lib/db";
import { equal, key } from "../src/lib/security";
import { connectKakaoSelf, importKakaoSelfConnection, kakaoAppKeys } from "../src/services/kakao-self-provider";
import { dispatchKakaoSelfBookings } from "../src/services/kakao-self-worker";

const setupOrigin = "http://127.0.0.1:3025";
const redirectUri = setupOrigin + "/callback";
const setupMinutes = 20;

function page(response: ServerResponse, status: number, content: string) {
  response.writeHead(status, {
    "Content-Type": "text/html;charset=utf-8", "Cache-Control": "no-store", "Referrer-Policy": "same-origin",
    "Content-Security-Policy": "default-src 'none'; form-action 'self' https://kauth.kakao.com; base-uri 'none'; frame-ancestors 'none'",
  });
  response.end(`<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>늘봄 카카오톡 연결</title><main><h1>늘봄 카카오톡 연결</h1>${content}</main></html>`);
}

async function formBody(request: IncomingMessage) {
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString();
    if (body.length > 4096) throw new Error("FORM_TOO_LARGE");
  }
  return new URLSearchParams(body);
}

async function runSetup() {
  const formNonce = randomBytes(24).toString("base64url");
  let pending: { state: string; keys: ReturnType<typeof kakaoAppKeys.parse> } | undefined;
  let connected = false;
  const form = `<form method="post" action="/connect" autocomplete="off"><input type="hidden" name="nonce" value="${formNonce}">
    <p><label>REST API 키 <input name="clientId" required></label></p>
    <p><label>클라이언트 시크릿 <input name="clientSecret" type="password" required></label></p>
    <button>카카오계정 연결</button></form>`;

  async function handle(request: IncomingMessage, response: ServerResponse) {
    const url = new URL(request.url ?? "/", setupOrigin);
    if (request.headers.host !== new URL(setupOrigin).host || url.origin !== setupOrigin) return page(response, 403, "<p>로컬 설정 주소를 사용해 주세요.</p>");
    if (request.method === "GET" && url.pathname === "/") return page(response, 200, form);
    if (request.method === "POST" && url.pathname === "/connect" && !connected) {
      if (request.headers.origin !== setupOrigin) return page(response, 403, "<p>로컬 설정 주소를 사용해 주세요.</p>");
      const data = await formBody(request);
      if (!equal(data.get("nonce") ?? "", formNonce)) return page(response, 403, "<p>설정 화면을 다시 열어 주세요.</p>");
      const keys = kakaoAppKeys.safeParse({ clientId: data.get("clientId"), clientSecret: data.get("clientSecret") });
      if (!keys.success) return page(response, 400, "<p>카카오 앱 키와 시크릿을 확인해 주세요.</p>" + form);
      pending = { keys: keys.data, state: randomBytes(32).toString("base64url") };
      const authorize = new URL("https://kauth.kakao.com/oauth/authorize");
      authorize.search = new URLSearchParams({
        client_id: pending.keys.clientId, redirect_uri: redirectUri, response_type: "code", state: pending.state, scope: "talk_message",
      }).toString();
      response.writeHead(303, { Location: authorize.href, "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" }).end();
      return;
    }
    if (request.method === "GET" && url.pathname === "/callback") {
      const code = url.searchParams.get("code");
      if (!pending || !equal(url.searchParams.get("state") ?? "", pending.state)) return page(response, 403, "<p>설정 화면에서 다시 연결해 주세요.</p>");
      const { keys } = pending;
      pending = undefined;
      if (code && code.length <= 2048) {
        try {
          await connectKakaoSelf(keys, code, redirectUri);
          connected = true;
        } catch {
          console.error("카카오계정 연결 실패. 앱 설정과 메시지 전송 동의 항목을 확인해 주세요.");
        }
      }
      response.writeHead(303, { Location: connected ? "/connected" : "/retry", "Referrer-Policy": "no-referrer", "Cache-Control": "no-store" }).end();
      return;
    }
    if (request.method === "GET" && url.pathname === "/connected" && connected) {
      page(response, 200, "<p>카카오톡 나와의 채팅 연결이 완료됐습니다.</p>");
      console.log("카카오톡 나와의 채팅 연결 완료");
      server.close();
      return;
    }
    if (request.method === "GET" && url.pathname === "/retry") return page(response, 400, "<p>앱의 리다이렉트 URI와 카카오톡 메시지 전송 동의 항목을 확인한 후 다시 연결해 주세요.</p>" + form);
    page(response, 404, "<p>설정 화면을 열어 주세요.</p>");
  }

  const server = createServer((request, response) => {
    void handle(request, response).catch(() => page(response, 400, "<p>연결 요청을 확인할 수 없습니다.</p>"));
  });
  server.requestTimeout = 15_000;
  await new Promise<void>((resolve, reject) => {
    const timeout = globalThis.setTimeout(() => server.close(), setupMinutes * 60_000);
    server.once("error", error => { clearTimeout(timeout); reject(error); });
    server.once("close", () => { clearTimeout(timeout); resolve(); });
    server.listen(3025, "127.0.0.1", () => console.log("카카오톡 계정 연결 " + setupOrigin));
  });
  if (!connected) process.exitCode = 1;
}

async function main() {
  key("KAKAO_SELF_STORAGE_KEY");
  if (process.argv.includes("--connect")) return runSetup();
  if (process.env.KAKAO_SELF_BOOKINGS_ENABLED !== "true") throw new Error("KAKAO_SELF_DISABLED");
  const connectionUrl = process.env.KAKAO_SELF_CONNECTION_DATABASE_URL;
  const connectionDb = connectionUrl ? new PrismaClient({ datasourceUrl: connectionUrl }) : db;
  const watch = process.argv.includes("--watch");
  try {
    if (process.env.KAKAO_SELF_CONNECTION_IMPORT) {
      await importKakaoSelfConnection(process.env.KAKAO_SELF_CONNECTION_IMPORT, connectionDb);
    }
    do {
      try {
        const count = await dispatchKakaoSelfBookings(connectionDb);
        if (count || !watch) console.log("카카오톡 예약 알림 처리 건수", count);
      } catch {
        console.error("카카오톡 예약 알림을 확인할 수 없습니다. DB 연결 또는 카카오계정 연결을 확인해 주세요.");
        if (!watch) { process.exitCode = 1; return; }
        await setTimeout(55_000);
      }
      if (watch) await setTimeout(5_000);
    } while (watch);
  } finally {
    if (connectionUrl) await connectionDb.$disconnect();
  }
}

void main().catch(() => {
  console.error("카카오톡 예약 알림 설정과 로컬 연결 포트를 확인해 주세요.");
  process.exitCode = 1;
}).finally(() => db.$disconnect());

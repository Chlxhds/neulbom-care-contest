import { isIP } from "node:net";
import { z } from "zod";
import type { NotificationType } from "@prisma/client";
import { clockLabel, dateKey, DAY } from "@/lib/time";

const nhnHost = "https://kakaotalk-bizmessage.api.nhncloudservice.com";
const koreanMobile = /^010\d{8}$/;
const templateCode = z.string().trim().min(1).max(20);

type Environment = Readonly<Record<string, string | undefined>>;
type RecipientPolicy =
  | { mode: "test"; outboxProvider: "kakao"; testRecipient: string }
  | { mode: "booking"; outboxProvider: "kakao-booking" };

export function normalizeBookingRecipient(value: string | undefined) {
  const phone = value?.trim().replace(/[- ]/g, "") ?? "";
  return koreanMobile.test(phone) && !phone.startsWith("0100000") ? phone : null;
}

function canNotifyBookings(env: Environment) {
  if (env.APP_MODE !== "production") return false;
  try {
    const url = new URL(env.APP_ORIGIN ?? "");
    const host = url.hostname.replace(/\.$/, "");
    return url.protocol === "https:" && url.origin === env.APP_ORIGIN &&
      host.includes(".") && !host.endsWith(".localhost") && !isIP(host);
  } catch {
    return false;
  }
}

export function readAlimtalkPolicy(env: Environment = process.env): RecipientPolicy | null {
  if (env.NOTIFICATION_PROVIDER !== "kakao") return null;
  const mode = env.KAKAO_ALIMTALK_RECIPIENT_MODE ?? "test";
  if (mode === "booking") return canNotifyBookings(env) ? { mode, outboxProvider: "kakao-booking" } : null;
  if (mode !== "test") return null;
  const testRecipient = normalizeBookingRecipient(env.KAKAO_ALIMTALK_TEST_RECIPIENT);
  return testRecipient ? { mode, outboxProvider: "kakao", testRecipient } : null;
}

export function authorizedAlimtalkRecipient(policy: RecipientPolicy, value: string) {
  const phone = normalizeBookingRecipient(value);
  if (!phone || (policy.mode === "test" && phone !== policy.testRecipient)) return null;
  return phone;
}

const configSchema = z.object({
  appKey: z.string().trim().min(1).max(200).regex(/^[A-Za-z0-9_-]+$/),
  secretKey: z.string().trim().min(1).max(200).regex(/^[\x21-\x7e]+$/),
  senderKey: z.string().trim().regex(/^[a-zA-Z0-9]{40}$/),
  timelineTemplate: templateCode,
  reportTemplate: templateCode,
}).refine(config => config.timelineTemplate !== config.reportTemplate);

type AlimtalkConfig = z.infer<typeof configSchema> & { recipientPolicy: RecipientPolicy };

export function readAlimtalkConfig(env: Environment = process.env): AlimtalkConfig | null {
  const recipientPolicy = readAlimtalkPolicy(env);
  if (!recipientPolicy) return null;
  const result = configSchema.safeParse({
    appKey: env.NHN_ALIMTALK_APP_KEY,
    secretKey: env.NHN_ALIMTALK_SECRET_KEY,
    senderKey: env.NHN_ALIMTALK_SENDER_KEY,
    timelineTemplate: env.NHN_ALIMTALK_TIMELINE_TEMPLATE,
    reportTemplate: env.NHN_ALIMTALK_REPORT_TEMPLATE,
  });
  return result.success ? { ...result.data, recipientPolicy } : null;
}

const providerHeader = z.object({ header: z.object({ isSuccessful: z.boolean(), resultCode: z.number().int() }) });
const ticketSchema = z.object({
  requestId: z.string().min(1).max(200),
  recipientSeq: z.number().int().nonnegative(),
});

const sendSchema = providerHeader.extend({
  message: z.object({
    requestId: ticketSchema.shape.requestId,
    sendResults: z.array(z.object({
      recipientSeq: ticketSchema.shape.recipientSeq,
      resultCode: z.number().int(),
    })).length(1),
  }),
});
const deliverySchema = ticketSchema.extend({
  messageStatus: z.string(),
  resultCode: z.string().nullish(),
});
const lookupSchema = providerHeader.extend({
  messageSearchResultResponse: z.object({
    messages: z.array(deliverySchema.extend({ senderGroupingKey: z.string().nullish() })),
  }),
});
const statusSchema = providerHeader.extend({ message: deliverySchema });

type Ticket = z.infer<typeof ticketSchema>;
type Delivery = { ticket: Ticket; status: "ACCEPTED" | "SENT" | "FAILED" | "NEEDS_REVIEW"; errorCode?: string };
type Submission = { kind: "accepted"; ticket: Ticket } | { kind: "rejected" | "uncertain"; errorCode: string };
const completedStatuses = new Set(["FAILED", "CANCEL"]);
const definiteRejections = new Set([4, -1000, -1001, -1014, -1017]);

function checkedDelivery(data: z.infer<typeof deliverySchema>): Delivery {
  const ticket = { requestId: data.requestId, recipientSeq: data.recipientSeq };
  const resultCode = data.resultCode ?? "";
  const errorCode = /^[A-Z0-9_-]{1,20}$/.test(resultCode) ? "NHN_" + resultCode : "NHN_DELIVERY_STATUS";
  if (resultCode === "3005") return { ticket, status: "NEEDS_REVIEW", errorCode };
  if (completedStatuses.has(data.messageStatus) || resultCode === "MRC02") return { ticket, status: "FAILED", errorCode };
  if (data.messageStatus === "COMPLETED") {
    if (["", "MRC01", "1000", "0"].includes(resultCode)) return { ticket, status: "SENT" };
    return { ticket, status: "FAILED", errorCode };
  }
  return { ticket, status: "ACCEPTED" };
}

function nhnDate(value: Date) {
  return dateKey(value) + " " + clockLabel(value);
}

export class NhnAlimtalkProvider {
  constructor(private readonly config: AlimtalkConfig, private readonly request: typeof fetch = fetch) {}

  get outboxProvider() {
    return this.config.recipientPolicy.outboxProvider;
  }

  private async call(path: string, init: RequestInit = {}) {
    const url = nhnHost + "/alimtalk/v2.3/appkeys/" + encodeURIComponent(this.config.appKey) + path;
    const response = await this.request(url, {
      ...init,
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(12_000),
      headers: {
        "Content-Type": "application/json;charset=UTF-8",
        "X-Secret-Key": this.config.secretKey,
        ...init.headers,
      },
    });
    const body: unknown = await response.json().catch(() => null);
    return { response, body };
  }

  async send(id: string, type: NotificationType, recipient: string): Promise<Submission> {
    const phone = authorizedAlimtalkRecipient(this.config.recipientPolicy, recipient);
    if (!phone) return { kind: "rejected", errorCode: "RECIPIENT_NOT_ALLOWED" };
    const templateCode = type === "TIMELINE" ? this.config.timelineTemplate : this.config.reportTemplate;
    try {
      const { response, body } = await this.call("/messages", {
        method: "POST",
        headers: { "X-NC-API-IDEMPOTENCY-KEY": id },
        body: JSON.stringify({
          senderKey: this.config.senderKey, templateCode, senderGroupingKey: id,
          recipientList: [{ recipientNo: phone, resendParameter: { isResend: false } }],
        }),
      });
      const header = providerHeader.safeParse(body);
      if (header.success && !header.data.header.isSuccessful) {
        const resultCode = header.data.header.resultCode;
        return {
          kind: definiteRejections.has(resultCode) ? "rejected" : "uncertain",
          errorCode: "NHN_" + resultCode,
        };
      }
      if (!response.ok) return { kind: "uncertain", errorCode: "NHN_HTTP_" + response.status };
      const parsed = sendSchema.safeParse(body);
      if (!parsed.success) return { kind: "uncertain", errorCode: "NHN_INVALID_RESPONSE" };
      const { requestId, sendResults: [recipientResult] } = parsed.data.message;
      // The recipient result reports acceptance of this request. Delivery is checked separately.
      if (recipientResult.resultCode !== 0) return { kind: "rejected", errorCode: "NHN_" + recipientResult.resultCode };
      return { kind: "accepted", ticket: { requestId, recipientSeq: recipientResult.recipientSeq } };
    } catch {
      return { kind: "uncertain", errorCode: "NHN_NO_RESPONSE" };
    }
  }

  async findRequest(id: string, attemptedAt: Date, now: Date): Promise<Delivery | null> {
    const params = new URLSearchParams({
      senderGroupingKey: id,
      senderKey: this.config.senderKey,
      startCreateDate: nhnDate(new Date(attemptedAt.getTime() - DAY)),
      endCreateDate: nhnDate(now),
    });
    const { response, body } = await this.call("/messages?" + params);
    const result = lookupSchema.safeParse(body);
    if (!response.ok || !result.success || !result.data.header.isSuccessful) throw new Error("NHN_LOOKUP_FAILED");
    const matches = result.data.messageSearchResultResponse.messages.filter(message => message.senderGroupingKey === id);
    if (matches.length > 1) throw new Error("NHN_MULTIPLE_RESULTS");
    return matches.length === 1 ? checkedDelivery(matches[0]) : null;
  }

  async delivery(ticket: Ticket): Promise<Delivery> {
    const path = "/messages/" + encodeURIComponent(ticket.requestId) + "/" + ticket.recipientSeq;
    const { response, body } = await this.call(path);
    const result = statusSchema.safeParse(body);
    if (!response.ok || !result.success || !result.data.header.isSuccessful ||
      result.data.message.requestId !== ticket.requestId || result.data.message.recipientSeq !== ticket.recipientSeq) {
      throw new Error("NHN_LOOKUP_FAILED");
    }
    return checkedDelivery(result.data.message);
  }
}


import type {
  IncomingMessage,
  ServerResponse
} from "node:http";

import {
  receiveProviderTestWebhook
} from "./providerWebhookInbox.service.js";

import { reconcileSignedProviderTestWebhook } from "./providerWebhookReconciliation.service.js";

const MAX_BODY_BYTES = 262144;

function respond(
  res: ServerResponse,
  status: number,
  body: Record<string, unknown>
): void {
  res.statusCode = status;
  res.setHeader(
    "Content-Type",
    "application/json; charset=utf-8"
  );
  res.setHeader("Cache-Control", "no-store");
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.end(JSON.stringify(body));
}

export async function handleProviderTestWebhook(
  req: IncomingMessage,
  res: ServerResponse
): Promise<void> {

  if (
    process.env.NODE_ENV !== "test" ||
    process.env.ENABLE_PROVIDER_WEBHOOK_INBOX !== "true" ||
    process.env.ENABLE_RAZORPAY_TEST_ORDERS !== "true" ||
    process.env.ENABLE_PROVIDER_PAYMENT_VERIFICATION !== "true"
  ) {
    respond(res, 404, {
      error: "WEBHOOK_DISABLED"
    });
    return;
  }

  if (req.method !== "POST") {
    respond(res, 405, {
      error: "METHOD_NOT_ALLOWED"
    });
    return;
  }

  const contentType = req.headers["content-type"];

  if (
    typeof contentType !== "string" ||
    contentType.split(";")[0]?.trim().toLowerCase() !==
      "application/json"
  ) {
    respond(res, 415, {
      error: "UNSUPPORTED_CONTENT_TYPE"
    });
    return;
  }

  const signature = req.headers["x-razorpay-signature"];
  const eventId = req.headers["x-razorpay-event-id"];

  if (
    typeof signature !== "string" ||
    !/^[a-fA-F0-9]{64}$/.test(signature) ||
    typeof eventId !== "string" ||
    !/^[A-Za-z0-9_-]{8,150}$/.test(eventId)
  ) {
    respond(res, 400, {
      error: "INVALID_WEBHOOK_HEADERS"
    });
    return;
  }

  const declaredLength = req.headers["content-length"];

  if (
    declaredLength !== undefined &&
    (
      !/^\d+$/.test(declaredLength) ||
      Number(declaredLength) > MAX_BODY_BYTES
    )
  ) {
    respond(res, 413, {
      error: "PAYLOAD_TOO_LARGE"
    });
    return;
  }

  try {

    const chunks: Buffer[] = [];
    let length = 0;

    for await (const chunk of req) {

      const buffer = Buffer.isBuffer(chunk)
        ? chunk
        : Buffer.from(chunk);

      length += buffer.length;

      if (length > MAX_BODY_BYTES) {
        respond(res, 413, {
          error: "PAYLOAD_TOO_LARGE"
        });
        return;
      }

      chunks.push(buffer);
    }

    const rawBody = Buffer.concat(chunks);

    if (rawBody.length === 0) {
      respond(res, 400, {
        error: "EMPTY_WEBHOOK_BODY"
      });
      return;
    }

    if (process.env.ENABLE_PROVIDER_WEBHOOK_RECONCILIATION === "true") {
      const result = await reconcileSignedProviderTestWebhook({
        rawBody, signature, eventId
      });
      respond(res,200,result);
      return;
    }

    const result = await receiveProviderTestWebhook({
      rawBody,
      signature,
      eventId
    });

    respond(res, 200, {
      received: true,
      reused: result.reused,
      reconciliationRequired: true,
      subscriptionActivationAllowed: false
    });

  } catch (error) {

    const message = error instanceof Error
      ? error.message
      : "";

    if (message === "WEBHOOK_EVENT_PAYLOAD_CONFLICT") {
      respond(res, 409, {
        error: "WEBHOOK_EVENT_CONFLICT"
      });
      return;
    }

    // Unknown failures remain retryable.
    // Never acknowledge an event that was not persisted.

    respond(res, 503, {
      error: "WEBHOOK_NOT_ACCEPTED"
    });
  }
}

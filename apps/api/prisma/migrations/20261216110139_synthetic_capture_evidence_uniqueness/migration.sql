BEGIN;

-- Prevent incomplete synthetic capture evidence.

ALTER TABLE public."SubscriptionEvent"
ADD CONSTRAINT "synthetic_capture_evidence_metadata_check"
CHECK (
    "action" <> 'SYNTHETIC_CAPTURE_EVIDENCE_RECORDED'
    OR
    (
        jsonb_typeof("metadata"::jsonb) = 'object'
        AND jsonb_typeof(
            "metadata"::jsonb -> 'paymentId'
        ) = 'string'
        AND jsonb_typeof(
            "metadata"::jsonb -> 'gatewayPaymentId'
        ) = 'string'
        AND (
            "metadata"::jsonb ->> 'paymentId'
        ) ~ '^[a-zA-Z0-9_-]{8,100}$'
        AND (
            "metadata"::jsonb ->> 'gatewayPaymentId'
        ) ~ '^pay_mock_[a-zA-Z0-9_]{8,80}$'
        AND (
            "metadata"::jsonb ->> 'mode'
        ) = 'TEST'
        AND (
            "metadata"::jsonb -> 'synthetic'
        ) = 'true'::jsonb
        AND (
            "metadata"::jsonb -> 'realMoneyCollected'
        ) = 'false'::jsonb
        AND (
            "metadata"::jsonb -> 'providerVerified'
        ) = 'false'::jsonb
        AND (
            "metadata"::jsonb -> 'paymentMarkedPaid'
        ) = 'false'::jsonb
        AND (
            "metadata"::jsonb -> 'subscriptionActivationAllowed'
        ) = 'false'::jsonb
    ) IS TRUE
);

-- One synthetic capture evidence event per internal payment.

CREATE UNIQUE INDEX
"synthetic_capture_evidence_payment_unique"
ON public."SubscriptionEvent"
(
    ("metadata"::jsonb ->> 'paymentId')
)
WHERE
    "action" = 'SYNTHETIC_CAPTURE_EVIDENCE_RECORDED';

-- One synthetic capture evidence event per gateway payment ID.

CREATE UNIQUE INDEX
"synthetic_capture_evidence_gateway_unique"
ON public."SubscriptionEvent"
(
    ("metadata"::jsonb ->> 'gatewayPaymentId')
)
WHERE
    "action" = 'SYNTHETIC_CAPTURE_EVIDENCE_RECORDED';

COMMIT;
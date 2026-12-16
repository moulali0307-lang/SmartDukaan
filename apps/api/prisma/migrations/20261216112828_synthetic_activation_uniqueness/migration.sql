BEGIN;

ALTER TABLE public."SubscriptionEvent"
ADD CONSTRAINT synthetic_activation_metadata_check
CHECK (
    action <> 'SYNTHETIC_SUBSCRIPTION_ACTIVATED'
    OR (
        jsonb_typeof(metadata) = 'object'

        AND jsonb_typeof(
            metadata->'paymentId'
        ) = 'string'

        AND metadata->>'paymentId'
            ~ '^[a-zA-Z0-9_-]{8,100}$'

        AND jsonb_typeof(
            metadata->'evidenceId'
        ) = 'string'

        AND metadata->>'evidenceId'
            ~ '^[a-zA-Z0-9_-]{8,100}$'

        AND jsonb_typeof(
            metadata->'gatewayPaymentId'
        ) = 'string'

        AND metadata->>'gatewayPaymentId'
            ~ '^pay_mock_[a-zA-Z0-9_]{8,80}$'

        AND jsonb_typeof(
            metadata->'gatewayOrderId'
        ) = 'string'

        AND metadata->>'gatewayOrderId'
            ~ '^order_mock_[a-zA-Z0-9_]{8,80}$'

        AND metadata->>'mode' = 'TEST'
        AND metadata->>'currency' = 'INR'

        AND metadata->'synthetic' = 'true'::jsonb
        AND metadata->'signatureVerified' = 'true'::jsonb
        AND metadata->'databaseVerified' = 'true'::jsonb

        AND metadata->'providerVerified' = 'false'::jsonb
        AND metadata->'realMoneyCollected' = 'false'::jsonb

        AND metadata->'paymentMarkedPaid' = 'true'::jsonb
        AND metadata->'subscriptionActivated' = 'true'::jsonb

        AND metadata->'productionActivationAllowed' =
            'false'::jsonb

        AND metadata->'autoRenew' = 'false'::jsonb

    ) IS TRUE
);

CREATE UNIQUE INDEX synthetic_activation_payment_unique
ON public."SubscriptionEvent" (
    (metadata->>'paymentId')
)
WHERE action = 'SYNTHETIC_SUBSCRIPTION_ACTIVATED';

CREATE UNIQUE INDEX synthetic_activation_gateway_unique
ON public."SubscriptionEvent" (
    (metadata->>'gatewayPaymentId')
)
WHERE action = 'SYNTHETIC_SUBSCRIPTION_ACTIVATED';

CREATE UNIQUE INDEX synthetic_activation_evidence_unique
ON public."SubscriptionEvent" (
    (metadata->>'evidenceId')
)
WHERE action = 'SYNTHETIC_SUBSCRIPTION_ACTIVATED';

COMMIT;
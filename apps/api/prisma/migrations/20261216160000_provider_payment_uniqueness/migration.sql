BEGIN;

ALTER TABLE "SubscriptionEvent"
ADD CONSTRAINT provider_payment_evidence_metadata_check
CHECK (
    CASE
        WHEN "action" IN (
            'PROVIDER_TEST_ORDER_LINKED',
            'PROVIDER_TEST_CAPTURE_VERIFIED',
            'PROVIDER_TEST_SUBSCRIPTION_ACTIVATED'
        )
        THEN (
            jsonb_typeof("metadata") = 'object'
            AND jsonb_typeof("metadata"->'paymentId') = 'string'
            AND ("metadata"->>'paymentId') ~ '^[A-Za-z0-9_-]{8,100}$'
            AND jsonb_typeof("metadata"->'gatewayOrderId') = 'string'
            AND ("metadata"->>'gatewayOrderId') ~ '^order_[A-Za-z0-9]{8,80}$'
            AND "metadata"->>'mode' = 'TEST'
            AND "metadata"->'synthetic' = 'false'::jsonb
            AND "metadata"->'realMoneyCollected' = 'false'::jsonb
            AND "metadata"->>'currency' = 'INR'
            AND jsonb_typeof("metadata"->'amountMinor') = 'number'
            AND CASE
                WHEN "action" IN (
                    'PROVIDER_TEST_CAPTURE_VERIFIED',
                    'PROVIDER_TEST_SUBSCRIPTION_ACTIVATED'
                )
                THEN (
                    jsonb_typeof("metadata"->'gatewayPaymentId') = 'string'
                    AND ("metadata"->>'gatewayPaymentId') ~ '^pay_[A-Za-z0-9]{8,80}$'
                    AND "metadata"->'signatureVerified' = 'true'::jsonb
                    AND "metadata"->'providerVerified' = 'true'::jsonb
                )
                ELSE TRUE
            END
            AND CASE
                WHEN "action" = 'PROVIDER_TEST_CAPTURE_VERIFIED'
                THEN (
                    "metadata"->'paymentMarkedPaid' = 'false'::jsonb
                    AND "metadata"->'subscriptionActivated' = 'false'::jsonb
                )
                WHEN "action" = 'PROVIDER_TEST_SUBSCRIPTION_ACTIVATED'
                THEN (
                    jsonb_typeof("metadata"->'evidenceId') = 'string'
                    AND "metadata"->'paymentMarkedPaid' = 'true'::jsonb
                    AND "metadata"->'subscriptionActivated' = 'true'::jsonb
                    AND "metadata"->'productionActivationAllowed' = 'false'::jsonb
                    AND "metadata"->'autoRenew' = 'false'::jsonb
                )
                ELSE TRUE
            END
        ) IS TRUE
        ELSE TRUE
    END
);

CREATE UNIQUE INDEX provider_order_internal_unique
ON "SubscriptionEvent" (("metadata"->>'paymentId'))
WHERE "action" = 'PROVIDER_TEST_ORDER_LINKED';

CREATE UNIQUE INDEX provider_order_gateway_unique
ON "SubscriptionEvent" (("metadata"->>'gatewayOrderId'))
WHERE "action" = 'PROVIDER_TEST_ORDER_LINKED';

CREATE UNIQUE INDEX provider_capture_internal_unique
ON "SubscriptionEvent" (("metadata"->>'paymentId'))
WHERE "action" = 'PROVIDER_TEST_CAPTURE_VERIFIED';

CREATE UNIQUE INDEX provider_capture_gateway_unique
ON "SubscriptionEvent" (("metadata"->>'gatewayPaymentId'))
WHERE "action" = 'PROVIDER_TEST_CAPTURE_VERIFIED';

CREATE UNIQUE INDEX provider_activation_internal_unique
ON "SubscriptionEvent" (("metadata"->>'paymentId'))
WHERE "action" = 'PROVIDER_TEST_SUBSCRIPTION_ACTIVATED';

CREATE UNIQUE INDEX provider_activation_gateway_unique
ON "SubscriptionEvent" (("metadata"->>'gatewayPaymentId'))
WHERE "action" = 'PROVIDER_TEST_SUBSCRIPTION_ACTIVATED';

CREATE UNIQUE INDEX provider_activation_evidence_unique
ON "SubscriptionEvent" (("metadata"->>'evidenceId'))
WHERE "action" = 'PROVIDER_TEST_SUBSCRIPTION_ACTIVATED';

COMMIT;

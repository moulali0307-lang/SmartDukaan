BEGIN;
SET LOCAL lock_timeout = '10s';

-- Verify the exact previous check before replacing it. Temporary rows only.
CREATE TEMP TABLE mb_m4_expected_old ("action" text, "metadata" jsonb) ON COMMIT DROP;
ALTER TABLE mb_m4_expected_old ADD CONSTRAINT mb_m4_old_check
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

DO $guard$
DECLARE actual_def text; expected_def text;
BEGIN
  SELECT pg_get_constraintdef(oid) INTO actual_def FROM pg_constraint
    WHERE conrelid = 'public."SubscriptionEvent"'::regclass
      AND conname = 'provider_payment_evidence_metadata_check' AND convalidated;
  SELECT pg_get_constraintdef(oid) INTO expected_def FROM pg_constraint
    WHERE conrelid = 'pg_temp.mb_m4_expected_old'::regclass AND conname = 'mb_m4_old_check';
  IF actual_def IS NULL OR expected_def IS NULL OR actual_def <> expected_def THEN
    RAISE EXCEPTION 'Existing provider constraint differs from expected source';
  END IF;
END;
$guard$;

CREATE TEMP TABLE mb_m4_control ("action" text, "metadata" jsonb) ON COMMIT DROP;
ALTER TABLE mb_m4_control ADD CONSTRAINT mb_m4_control_check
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
                    AND (
                        (
                            "metadata"->'signatureVerified' = 'true'::jsonb
                            AND COALESCE("metadata"->>'verificationSource', 'CHECKOUT_SIGNATURE') = 'CHECKOUT_SIGNATURE'
                            AND COALESCE("metadata"->'providerApiReconciled', 'false'::jsonb) = 'false'::jsonb
                        )
                        OR (
                            "metadata"->'signatureVerified' = 'false'::jsonb
                            AND "metadata"->>'verificationSource' = 'PROVIDER_API_RECONCILIATION'
                            AND "metadata"->'providerApiReconciled' = 'true'::jsonb
                        )
                    )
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

DO $tests$
DECLARE
  base jsonb := '{"paymentId":"test-payment-0001","gatewayOrderId":"order_test12345678","gatewayPaymentId":"pay_test12345678","mode":"TEST","synthetic":false,"realMoneyCollected":false,"currency":"INR","amountMinor":100,"providerVerified":true,"paymentMarkedPaid":false,"subscriptionActivated":false}'::jsonb;
  legacy jsonb;
  api jsonb;
  activated jsonb;
  bad jsonb;
BEGIN
  legacy := base || '{"signatureVerified":true}'::jsonb;
  api := base || '{"signatureVerified":false,"verificationSource":"PROVIDER_API_RECONCILIATION","providerApiReconciled":true}'::jsonb;
  activated := api || '{"paymentMarkedPaid":true,"subscriptionActivated":true,"evidenceId":"test-evidence-0001","productionActivationAllowed":false,"autoRenew":false}'::jsonb;
  INSERT INTO mb_m4_control VALUES ('PROVIDER_TEST_CAPTURE_VERIFIED', legacy), ('PROVIDER_TEST_CAPTURE_VERIFIED', api), ('PROVIDER_TEST_SUBSCRIPTION_ACTIVATED', activated);
  FOR bad IN SELECT * FROM unnest(ARRAY[
    api - 'verificationSource',
    api - 'providerApiReconciled',
    api - 'signatureVerified',
    api || '{"providerApiReconciled":false}'::jsonb,
    api || '{"providerVerified":false}'::jsonb,
    api || '{"mode":"LIVE"}'::jsonb,
    api || '{"synthetic":true}'::jsonb,
    api || '{"realMoneyCollected":true}'::jsonb,
    api || '{"signatureVerified":true}'::jsonb,
    legacy || '{"signatureVerified":false}'::jsonb
  ]) LOOP
    BEGIN
      INSERT INTO mb_m4_control VALUES ('PROVIDER_TEST_CAPTURE_VERIFIED', bad);
      RAISE EXCEPTION 'Invalid provider evidence was accepted';
    EXCEPTION WHEN check_violation THEN NULL;
    END;
  END LOOP;
  BEGIN
    INSERT INTO mb_m4_control VALUES ('PROVIDER_TEST_SUBSCRIPTION_ACTIVATED', activated || '{"productionActivationAllowed":true}'::jsonb);
    RAISE EXCEPTION 'Invalid production activation was accepted';
  EXCEPTION WHEN check_violation THEN NULL;
  END;
END;
$tests$;

-- Add and validate before dropping the old check. All seven existing unique
-- indexes and both synthetic checks are untouched. Atomic DDL.
ALTER TABLE public."SubscriptionEvent" ADD CONSTRAINT provider_payment_evidence_metadata_v2_check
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
                    AND (
                        (
                            "metadata"->'signatureVerified' = 'true'::jsonb
                            AND COALESCE("metadata"->>'verificationSource', 'CHECKOUT_SIGNATURE') = 'CHECKOUT_SIGNATURE'
                            AND COALESCE("metadata"->'providerApiReconciled', 'false'::jsonb) = 'false'::jsonb
                        )
                        OR (
                            "metadata"->'signatureVerified' = 'false'::jsonb
                            AND "metadata"->>'verificationSource' = 'PROVIDER_API_RECONCILIATION'
                            AND "metadata"->'providerApiReconciled' = 'true'::jsonb
                        )
                    )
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
ALTER TABLE public."SubscriptionEvent" DROP CONSTRAINT provider_payment_evidence_metadata_check;
ALTER TABLE public."SubscriptionEvent" RENAME CONSTRAINT provider_payment_evidence_metadata_v2_check TO provider_payment_evidence_metadata_check;
COMMIT;

CREATE SCHEMA IF NOT EXISTS "public";

CREATE TABLE "users" (
    "id" TEXT NOT NULL,
    "username" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "pin_hash" TEXT NOT NULL,
    "email" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "products" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "category_type" TEXT NOT NULL,
    "package_spec" TEXT,
    "actives" TEXT,
    "pcpb_reg" TEXT,
    "supplier" TEXT,
    "batch_no" TEXT,
    "expiry_date" TEXT,
    "days_to_expiry" INTEGER NOT NULL DEFAULT 0,
    "stock_count" INTEGER NOT NULL DEFAULT 0,
    "unit" TEXT,
    "min_stock" INTEGER NOT NULL DEFAULT 0,
    "cost_price" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "retail_price" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "margin_percent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "tax_exempt" BOOLEAN NOT NULL DEFAULT false,
    "urgent" BOOLEAN NOT NULL DEFAULT false,
    "dosage_note" TEXT,
    "shelf_location" TEXT,
    "kephis_tagged" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "products_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "farmers" (
    "id" TEXT NOT NULL,
    "national_id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "location" TEXT,
    "acreage" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "crops" TEXT,
    "cooperative" TEXT,
    "coop_member_no" TEXT,
    "verification_status" TEXT,
    "credit_limit" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "outstanding_balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "due_date" TEXT,
    "days_overdue" INTEGER NOT NULL DEFAULT 0,
    "last_purchase_date" TEXT,
    "status" TEXT NOT NULL DEFAULT 'good',
    "notes" TEXT,
    "soil_ph" DOUBLE PRECISION,
    "agronomist_advisor" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "farmers_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "transactions" (
    "id" TEXT NOT NULL,
    "time" TEXT NOT NULL,
    "type" TEXT NOT NULL,
    "farmer_name" TEXT NOT NULL,
    "agricultural_block" TEXT,
    "items_summary" TEXT NOT NULL,
    "total_amount" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "channel" TEXT NOT NULL,
    "channel_ref" TEXT,
    "status" TEXT NOT NULL,
    "credit_amount" DOUBLE PRECISION,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "transactions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "denominations" (
    "denomination" TEXT NOT NULL,
    "unit_value" INTEGER NOT NULL,
    "count" INTEGER NOT NULL DEFAULT 0,
    "subtotal" DOUBLE PRECISION NOT NULL DEFAULT 0,

    CONSTRAINT "denominations_pkey" PRIMARY KEY ("denomination")
);

CREATE TABLE "inward_lines" (
    "id" TEXT NOT NULL,
    "sku" TEXT NOT NULL,
    "spec" TEXT,
    "batch_no" TEXT,
    "pcpb_no" TEXT,
    "expiry" TEXT,
    "ordered" INTEGER NOT NULL DEFAULT 0,
    "received" INTEGER NOT NULL DEFAULT 0,
    "condition" TEXT,
    "unit_cost" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "extended" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "status" TEXT NOT NULL,
    "is_flagged" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "inward_lines_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "audit_logs" (
    "id" SERIAL NOT NULL,
    "timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "username" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "details" TEXT,
    "prev_hash" TEXT,
    "hash" TEXT,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "shift_records" (
    "id" TEXT NOT NULL,
    "cashier_id" TEXT NOT NULL,
    "cashier_name" TEXT NOT NULL,
    "opened_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "closed_at" TIMESTAMP(3),
    "opening_float" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "closing_cash" DOUBLE PRECISION,
    "expected_cash" DOUBLE PRECISION,
    "variance" DOUBLE PRECISION,
    "manager_name" TEXT,
    "status" TEXT NOT NULL DEFAULT 'open',

    CONSTRAINT "shift_records_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "store_subscription" (
    "store_id" TEXT NOT NULL,
    "store_name" TEXT NOT NULL,
    "owner_phone" TEXT NOT NULL,
    "daily_rate" INTEGER NOT NULL DEFAULT 100,
    "wallet_balance" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "licensed_until" TIMESTAMP(3) NOT NULL,
    "subscription_status" TEXT NOT NULL DEFAULT 'active',
    "daraja_type" TEXT NOT NULL DEFAULT 'BuyGoods',
    "daraja_shortcode" TEXT,
    "daraja_consumer_key_encrypted" TEXT,
    "daraja_consumer_secret_encrypted" TEXT,
    "daraja_passkey_encrypted" TEXT,
    "daraja_active" BOOLEAN NOT NULL DEFAULT false,
    "updated_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "store_subscription_pkey" PRIMARY KEY ("store_id")
);

CREATE TABLE "saas_payment_logs" (
    "id" TEXT NOT NULL,
    "store_id" TEXT NOT NULL,
    "mpesa_receipt" TEXT NOT NULL,
    "amount" DOUBLE PRECISION NOT NULL,
    "phone" TEXT NOT NULL,
    "days_added" INTEGER NOT NULL,
    "processed_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "saas_payment_logs_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "sms_outbox" (
    "id" TEXT NOT NULL,
    "recipient_phone" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'queued',
    "provider_ref" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sms_outbox_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "users_username_key" ON "users"("username");
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");
CREATE UNIQUE INDEX "saas_payment_logs_mpesa_receipt_key" ON "saas_payment_logs"("mpesa_receipt");

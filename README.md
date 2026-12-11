# Mana Business

### Smart Retail Billing & Shop Management Platform

Mana Business is a modern retail management platform designed
for kirana stores, grocery shops, supermarkets and small businesses.

The platform aims to simplify billing, inventory, customer credit,
supplier management and business analytics.

## Project Status

Active Development | India First

The application is currently under development and is not yet
certified for production use.

## Core Modules

| Module | Development Status |
|---|---|
| User Registration | Implemented |
| Login and Authentication | Implemented |
| Password Reset and OTP | Testing Required |
| Business Dashboard | Implemented |
| Store Settings | Implemented |
| Product Management | Implemented |
| Category Management | Implemented |
| Barcode Management | Implemented |
| Product Import | Implemented |
| Product Requests | Implemented |
| Inventory Management | Implemented |
| Stock Adjustment | Implemented |
| Stock Movement History | Implemented |
| Billing and POS | In Development |
| Customer Management | Implemented - Testing Required |
| Customer Purchase History | Testing Required |
| Udhaar and Credit Ledger | Testing Required |
| Customer Repayments | Testing Required |
| Credit Payment Receipts | Testing Required |
| WhatsApp Credit Reminders | Testing Required |
| Supplier Management | Implemented - Testing Required |
| Purchase Management | Implemented - Testing Required |
| Supplier Payments | Implemented - Testing Required |
| Sales Returns and Refunds | Planned |
| Reports and Analytics | In Development |
| WhatsApp Invoice Sharing | Planned |
| Multi-language Support | Planned |
| Super Admin Portal | Planned |
| Mobile Application | Planned |
| Cloud Deployment | Planned |

Implementation status does not imply production readiness.

## Technology Stack

### Frontend

- React
- TypeScript
- Vite
- React Router
- CSS
- Responsive Web Design

### Backend

- Node.js
- Express.js
- TypeScript
- Prisma ORM
- Zod Validation
- JWT Authentication

### Database

- PostgreSQL
- Prisma Database Migrations

### Development Tools

- Visual Studio Code
- Git and GitHub
- npm
- PowerShell

## System Architecture

    React Web Application
             |
             v
       Express REST API
             |
             v
          Prisma ORM
             |
             v
         PostgreSQL

## Project Structure

    SmartDukaan/
    |
    |-- apps/
    |   |-- api/
    |   |   |-- prisma/
    |   |   |-- src/
    |   |   |   |-- routes/
    |   |   |   |-- services/
    |   |   |   |-- middleware/
    |   |   |   |-- lib/
    |   |
    |   |-- web/
    |   |   |-- src/
    |   |   |   |-- components/
    |   |   |   |-- pages/
    |   |   |   |-- services/
    |   |   |   |-- utils/
    |   |
    |   |-- mobile/
    |
    |-- packages/
    |   |-- shared/
    |
    |-- README.md

## Security Architecture

- Password hashing using bcrypt
- JWT-based authentication
- Role-based access control
- Store-level data isolation
- API request validation
- Authentication rate limiting
- Secure database transaction design
- Credit transaction reference validation

Security controls require end-to-end verification before launch.

## User Roles

| Role | Responsibility |
|---|---|
| Owner | Complete store management |
| Manager | Store operations and management |
| Cashier | Billing and customer operations |
| Staff | Assigned store operations |

## Local Installation

### Requirements

- Node.js
- npm
- PostgreSQL
- Git

### Clone Repository

    git clone https://github.com/moulali0307-lang/SmartDukaan.git
    cd SmartDukaan

### Backend Setup

    cd apps/api
    npm install

Configure the required environment variables in the local .env file,
including DATABASE_URL and authentication configuration.

    npx prisma generate
    npx prisma migrate dev
    npm run dev

Backend URL:

    http://localhost:4000

### Frontend Setup

Open a second terminal.

    cd apps/web
    npm install
    npm run dev

Frontend URL:

    http://localhost:5173

### Health Check

    http://localhost:4000/api/health

## API Modules

| Endpoint | Purpose |
|---|---|
| /api/health | System health |
| /api/auth | Authentication |
| /api/dashboard | Business dashboard |
| /api/settings | Store settings |
| /api/pos | Point of sale |
| /api/customers | Customer management |
| /api/credit | Customer credit accounts |

Additional endpoints are maintained in the backend route files.

## Business Workflow

    Supplier
       |
       v
    Purchase Management
       |
       v
    Product and Inventory
       |
       v
    Billing and POS
       |
       v
    Customer and Credit Accounts
       |
       v
    Reports and Analytics

This represents the intended complete business workflow.
Some integrations are still under development.

## Development Roadmap

### Phase 1 - Foundation

Authentication, store registration, dashboard and settings.

### Phase 2 - Products and Inventory

Product management, barcode scanning and stock operations.

### Phase 3 - Billing and Customers

POS billing, customer management and customer credit accounts.

### Phase 4 - Suppliers and Purchases

Supplier registration, purchase invoices, automatic stock updates
and supplier payment tracking.

### Phase 5 - Business Intelligence

Sales reports, profit reports, returns, tax reports and analytics.

### Phase 6 - Commercial Launch

Cloud deployment, security testing, performance optimization,
mobile applications and multi-language support.

## Production Readiness Checklist

- [ ] Complete end-to-end billing tests
- [ ] Verify customer credit and repayment transactions
- [ ] Integrate customer credit with POS
- [ ] Verify password reset email delivery
- [ ] Complete supplier and purchase management
- [ ] Complete returns and refund management
- [ ] Verify store-level data isolation
- [ ] Complete security and performance testing
- [ ] Configure automated database backups
- [ ] Configure production deployment
- [ ] Complete real-store pilot testing

## Development Standards

- Modular architecture
- Type-safe application development
- Reusable frontend components
- Store-level data isolation
- Database migration management
- Regular testing and documentation updates
- Version control using Git and GitHub

Never commit passwords, API keys, environment secrets or
private customer information to the repository.

## Developer

**Shaik Moulali**

Project: Mana Business

GitHub: https://github.com/moulali0307-lang

## Vision

To make modern retail management accessible to small and medium
businesses through a simple, reliable and affordable digital platform.

---

Mana Business - Built for Smarter Businesses.

## Supplier and Purchase Management - December 8, 2026

### Supplier Management

- Create, edit and manage suppliers
- Supplier contact information and GSTIN
- Active and inactive supplier management
- Supplier search and filtering

### Purchase Management

- Create purchase invoice drafts
- Product selection and purchase pricing
- GST and quantity calculations
- Receive purchases and update inventory
- Purchase invoice details and printing
- Draft purchase cancellation

### Supplier Payments

- Cash, UPI and card payments
- Partial and full payments
- Outstanding balance tracking
- Payment history
- Duplicate payment protection

### Supplier Ledger

- Total purchases and payments
- Outstanding supplier balances
- Supplier search and payment filters
- Individual supplier account statements
- Running balance and transaction history
- Date range filtering
- CSV export and browser PDF printing

### API Endpoints

- GET /api/suppliers
- POST /api/suppliers
- GET /api/purchases
- POST /api/purchases
- GET /api/purchases/:id
- POST /api/purchases/:id/receive
- POST /api/purchases/:id/cancel
- POST /api/purchases/:id/payments
- GET /api/purchases/ledger/summary
- GET /api/purchases/ledger/:supplierId

### Database

- Supplier
- Purchase
- PurchaseItem
- PurchasePayment

Migration: 20261208043213_add_purchase_management

Status: Implementation added. End-to-end testing required.


<!-- INDUSTRY-UPDATE-START -->

## Multi-Industry Business Management Platform

**One Software. Every Business.**

Mana Business is evolving into a multi-industry POS,
inventory and business management platform.

### Core Platform Modules

- Authentication and role-based access
- Multi-store business management
- Dashboard and sales analytics
- POS billing and barcode scanning
- Product images and product management
- Inventory and stock movements
- Customer management and Udhaar ledger
- Supplier and purchase management
- Cash register management
- Sales returns and refunds
- Invoice branding and invoice history
- Subscription and platform administration
- Responsive desktop and mobile interface

### Multi-Industry Architecture

The platform includes a catalog of 19 business types.

| Business Type | Development Status |
|---|---|
| General Retail | Enabled |
| Kirana and Grocery | Enabled |
| Supermarket | Enabled |
| Medical and Pharmacy | Under development |
| Machinery and Equipment | Under development |
| Hardware and Tools | Under development |
| Electronics | Under development |
| Mobile and Accessories | Under development |
| Clothing and Fashion | Under development |
| Footwear | Under development |
| Wholesale and Distribution | Under development |
| Automobile Spare Parts | Planned |
| Restaurant and Hotel | Planned |
| Jewellery | Planned |
| Agriculture Supplies | Under development |
| Building Materials | Under development |
| Service and Repair | Planned |
| Manufacturing | Planned |
| Other Business | Planned |

### Industry Product Engine

- Business type registration architecture
- Business-specific permission foundation
- Dynamic product information
- Serial number and IMEI management
- Warranty calculation
- Batch number and expiry management
- Size and color variants
- Wholesale pricing configuration
- Minimum order quantity
- Industry-specific product management interface

### Industry POS Development

- Industry billing validation
- Sale allocation database architecture
- Serial checkout allocation service
- Duplicate checkout request protection
- Atomic transaction integration foundation
- Batch checkout allocation service
- Expired batch sale protection
- Variant checkout allocation service
- Quantity-based wholesale pricing service
- Industry invoice API integration work

### Transaction Safety

- Store-level data isolation
- Server-side price validation
- Checkout request idempotency
- Duplicate serial selection protection
- Conditional stock deduction
- Database transaction rollback
- Industry-specific sale allocation records

### Technology Stack

- Frontend: React, TypeScript, Vite
- Backend: Node.js, Express, TypeScript
- Database: PostgreSQL
- ORM: Prisma
- Authentication: JWT
- Validation: Zod
- Version Control: Git and GitHub

### Local Development

API:

    cd apps/api
    npm install
    npx prisma generate
    npm run dev

Frontend:

    cd apps/web
    npm install
    npm run dev

Local URLs:

- API: http://localhost:4000
- Web: http://localhost:5173

### Current Development Status

The multi-industry database and service foundations
are under active development.

Specialized checkout remains disabled until full POS
integration, inventory synchronization, returns,
permissions and runtime testing are completed.

### Upcoming Development

- Complete industry POS integration
- Dynamic industry billing interface
- Industry-specific printed invoices
- Batch and variant stock synchronization
- Specialized sales returns
- Industry subscription permissions
- Security and performance testing
- Production deployment

<!-- INDUSTRY-UPDATE-END -->


## Global Currency Integration

Mana Business is being extended into a multi-country POS
and business management platform.

### Supported Currency Foundations

- INR - Indian Rupee
- USD - US Dollar
- GBP - British Pound
- SAR - Saudi Riyal
- AED - UAE Dirham
- EUR - Euro
- CAD - Canadian Dollar
- AUD - Australian Dollar
- SGD - Singapore Dollar

### Development Progress

- Country-based store currency selection
- Centralized currency formatting context
- Sale currency database snapshot
- Store currency change protection
- Currency precision validation
- Country-specific payment configuration
- India-specific UPI availability
- Dashboard and billing currency integration
- Products and inventory currency integration
- Customer and supplier currency integration
- Customer credit and Udhaar management
- Purchase and expense currency integration
- Credit receipt currency formatting
- Cash register and transaction currency integration

### Financial Safety

- Existing monetary values are not converted automatically.
- Historical financial records must retain their original currency.
- Currency is determined by authenticated store configuration.
- International checkout remains restricted pending validation.
- Currency formatting does not represent exchange-rate conversion.

### Upcoming Development

- Global reports and analytics
- International PDF and Excel exports
- Sales invoice currency verification
- Store-specific timezone management
- International WhatsApp phone support
- Store settings synchronization
- International checkout activation
- End-to-end financial testing


## Global Currency and Timezone Engine

- Country-based store currency configuration.
- Dynamic currency formatting across financial modules.
- Currency snapshots for new sales and invoices.
- Store-specific timezone and business date calculations.
- Daylight saving time support and verification.
- Global dashboard, reports and financial exports.
- Database-backed store settings integration.
- Protected country, currency and timezone settings.
- Dynamic currency precision validation.
- 19 currencies eligible under the current checkout precision policy.
- International checkout feature flag foundation.
- International checkout and refund runtime testing pending.
- Zero and three-decimal checkout support pending.

## Signature Premium Development Update

### User Interface
- Ten selectable premium themes.
- Signature Emerald default theme.
- Premium dashboard, sidebar, header and POS styling.
- Shared workspace styling across business modules.
- Responsive web design foundation.
- Browser-local theme preference storage.

### Performance
- Route-level lazy loading across 21 routes.
- Reduced main JavaScript bundle size.
- Backend TypeScript compilation verified.
- Frontend production build verified.

### Platform Management
- Global launch and registration controls.
- Country, state and city access management.
- Super Admin subscription monitoring.
- Global currency and business timezone support.

### Subscription Development
- Mandatory 14-day trial policy.
- INR 1 verification workflow foundation.
- Mock payment and mandate simulation.
- Mock renewal and cancellation services.
- Production live-payment verification remains restricted.

### Pending Release Verification
- Complete browser and mobile visual testing.
- Settings theme preference integration.
- Regional access interface review.
- Four successful pilot bills and stock verification.
- Invoice printing and export verification.
- Shop pilot testing.
- Real payment gateway integration.
- Production deployment.
- Native Android and iOS applications.

This is a development checkpoint, not a production release.

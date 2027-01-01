# Security Specification — Retail Operations Excellence

## 1. Data Invariants
1. **Identity & Privilege Integrity**: Users cannot self-assign `super_admin`, `retail_ops_manager`, `area_manager`, or `management` on registration. Only the verified bootstrapped admin email (`alfikri.kahar@gmail.com` with `email_verified == true`) may bootstrap as `super_admin`; all other self-registered accounts default to `outlet_manager` until promoted by a `super_admin`.
2. **PII Isolation**: User email addresses and phone numbers live inside `/users/{userId}` and are strictly readable only by the owning user or a `super_admin`. Non-PII dropdown lookups read `/staffDirectory/{userId}`.
3. **Outlet Scope Isolation**: `outlet_manager` accounts may only read inspections, findings, corrective actions, and photos for outlets in their `assignedOutletIds`.
4. **Immutable Audit Trail**: `/auditLogs/{logId}` is strictly append-only (`update` and `delete` denied for everyone).
5. **Terminal State Locking**: Once an `outletInspection` has `locked: true` and `status == 'submitted'`, non-admin users cannot overwrite inspection responses, scores, or metadata—only `outlet_manager` acknowledgement updates or `super_admin` corrections (logged to `auditLogs`) are allowed.
6. **Temporal Integrity**: `createdAt` and `updatedAt` are validated against `request.time`; `createdAt` and ownership fields (`createdBy`, `inspectorId`, `assignedById`, `uploadedBy`) are immutable after creation.
7. **Strict Key & Size Boundaries**: Every `create` enforces `hasAll` and `hasOnly`. Every `update` is wrapped in `isValid[Entity](incoming())` and uses action-based `affectedKeys().hasOnly(...)`. Every string has an explicit `.size()` bound. Every document ID passes `isValidId()`.

## 2. Adversarial Test Payloads ("Dirty Dozen")
1. Self-promotion payload: `POST /users/{uid}` with `role: "super_admin"` by non-admin user -> `PERMISSION_DENIED`.
2. Email spoofing payload: Request with `email: "alfikri.kahar@gmail.com"` and `email_verified: false` -> `PERMISSION_DENIED`.
3. Cross-user PII read: `GET /users/{otherUid}` by `outlet_manager` -> `PERMISSION_DENIED`.
4. Shadow field injection: `POST /outlets/{id}` containing extra `isApproved: true` -> `PERMISSION_DENIED`.
5. ID poisoning: `PUT /outlets/a<1500 chars>` -> `PERMISSION_DENIED`.
6. Locked inspection overwrite: `UPDATE /outletInspections/{id}` changing `overallScore` when `existing().locked == true` by non-admin -> `PERMISSION_DENIED`.
7. Corrective action spoofing: `UPDATE /correctiveActions/{id}` setting `status: "closed"` by `outlet_manager` -> `PERMISSION_DENIED` (only Ops/Area/Admin can verify & close).
8. Audit log tampering: `DELETE /auditLogs/{id}` even by `super_admin` -> `PERMISSION_DENIED`.
9. Unbounded array injection: `POST /siteVisits/{id}` with 100 `outletIds` -> `PERMISSION_DENIED`.
10. Timestamp forgery: `POST /findings/{id}` with backdated client `createdAt` != `request.time` -> `PERMISSION_DENIED`.
11. Cross-outlet data read: `GET /findings/{id}` where `outletId` not in `outlet_manager`'s `assignedOutletIds` -> `PERMISSION_DENIED`.
12. Unauthenticated list query: `LIST /outlets` without auth -> `PERMISSION_DENIED`.

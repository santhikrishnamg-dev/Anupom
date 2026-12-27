# Anupom ERP — Deployment & Security Setup

## Owner / Super Admin Setup (Firebase Custom Claim)

Owner-level Super Admin access is controlled via the Firebase Auth custom claim `superAdmin: true` (never hard-coded by email in source code or Firestore rules). Each client Firebase project assigns its own owner(s) using `scripts/set-super-admin.cjs`.

### Prerequisites

1. Ensure the target user account already exists in **Firebase Authentication** for your client project and has a **verified email** (`emailVerified: true`). Firestore rules require both `request.auth.token.superAdmin == true` and `request.auth.token.email_verified == true`.
2. Authenticate the Firebase Admin SDK locally using a service account JSON key from **Firebase Console -> Project Settings -> Service Accounts -> Generate new private key**:
   ```bash
   export GOOGLE_APPLICATION_CREDENTIALS="/path/to/service-account.json"
   ```
   *(Alternatively, use `gcloud auth application-default login` with appropriate IAM permissions on the Firebase project.)*

### Grant Super Admin Claim

```bash
node scripts/set-super-admin.cjs owner@yourcompany.com
```

By default, the script reads `projectId` from `firebase-applet-config.json`. To target a different project explicitly:

```bash
node scripts/set-super-admin.cjs owner@yourcompany.com --project your-firebase-project-id
```

### Revoke Super Admin Claim

```bash
node scripts/set-super-admin.cjs owner@yourcompany.com --remove
```

### Important After Running

- Existing ID tokens remain cached for up to 1 hour. Have the user **sign out and sign back in** immediately so the client and Firestore rules pick up the refreshed custom claim.
- Do not commit service account JSON files to version control.

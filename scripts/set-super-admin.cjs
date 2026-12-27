#!/usr/bin/env node
'use strict';

/**
 * Anupom Trading & Contracting Company ERP — Grant or Revoke the Firebase `superAdmin` Custom Claim
 *
 * Usage:
 *   node scripts/set-super-admin.cjs owner@company.com
 *   node scripts/set-super-admin.cjs owner@company.com --remove
 *
 * Prerequisites:
 *   - Firebase Admin SDK credentials via GOOGLE_APPLICATION_CREDENTIALS=/path/to/serviceAccount.json
 *     or Application Default Credentials (`gcloud auth application-default login`).
 *   - Target Firebase project ID is resolved from:
 *       1) --project <projectId> CLI flag, OR
 *       2) FIREBASE_PROJECT_ID environment variable, OR
 *       3) ../firebase-applet-config.json (`projectId`).
 */

const fs = require('fs');
const path = require('path');
const admin = require('firebase-admin');

function parseArgs(argv) {
  const args = argv.slice(2);
  let email = '';
  let remove = false;
  let projectId = process.env.FIREBASE_PROJECT_ID || '';

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];
    if (arg === '--remove' || arg === '-r') {
      remove = true;
    } else if (arg === '--project' && args[i + 1]) {
      projectId = args[++i];
    } else if (!arg.startsWith('-') && !email) {
      email = arg.trim();
    }
  }

  return { email, remove, projectId };
}

function loadProjectIdFromConfig() {
  const configPath = path.join(__dirname, '..', 'firebase-applet-config.json');
  if (!fs.existsSync(configPath)) {
    return '';
  }
  try {
    const raw = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    return typeof raw.projectId === 'string' ? raw.projectId.trim() : '';
  } catch (err) {
    console.warn(`Warning: Could not parse ${configPath}: ${err.message}`);
    return '';
  }
}

async function main() {
  const { email, remove, projectId: cliProjectId } = parseArgs(process.argv);

  if (!email) {
    console.error('Usage: node scripts/set-super-admin.cjs <email> [--remove] [--project <projectId>]');
    process.exit(1);
  }

  const projectId = cliProjectId || loadProjectIdFromConfig();
  if (!projectId) {
    console.error(
      'Error: Could not determine Firebase projectId. Set FIREBASE_PROJECT_ID, pass --project <id>, or ensure firebase-applet-config.json exists.'
    );
    process.exit(1);
  }

  try {
    if (admin.apps.length === 0) {
      admin.initializeApp({ projectId });
    }

    const user = await admin.auth().getUserByEmail(email);
    const existingClaims = user.customClaims ? { ...user.customClaims } : {};

    if (remove) {
      delete existingClaims.superAdmin;
      await admin.auth().setCustomUserClaims(user.uid, existingClaims);
      console.log(`SUCCESS: Revoked 'superAdmin' custom claim.`);
    } else {
      existingClaims.superAdmin = true;
      await admin.auth().setCustomUserClaims(user.uid, existingClaims);
      console.log(`SUCCESS: Granted 'superAdmin: true' custom claim.`);
    }

    console.log(`  Project : ${projectId}`);
    console.log(`  Email   : ${user.email}`);
    console.log(`  UID     : ${user.uid}`);
    console.log(`  Verified: ${user.emailVerified}`);

    if (!remove && !user.emailVerified) {
      console.warn(
        '\nWARNING: user.emailVerified is false. Firestore rules require email_verified == true for superAdmin claim privileges. Verify this email in Firebase Auth or send a verification email.'
      );
    }

    console.log('\nNext step: Have the user sign out and sign back in so their ID token refreshes with the updated claim.');
    process.exit(0);
  } catch (err) {
    console.error('Failed to update superAdmin custom claim:', err.message || err);
    process.exit(1);
  }
}

main();

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { cert, getApps, initializeApp } from 'firebase-admin/app';
import { FieldValue, getFirestore } from 'firebase-admin/firestore';
import { searchRentals } from './rentalSearch.ts';
import { fingerprint } from './importLeads.ts';

export async function scheduledImport() {
  const config = JSON.parse(
    readFileSync('firebase-applet-config.json', 'utf8'),
  );
  const service = JSON.parse(process.env.RENTAL_FIREBASE_CREDENTIALS || '{}');
  if (!service.project_id || service.project_id !== config.projectId)
    throw new Error('Wrong project');
  const app =
    getApps().find((a) => a.name === 'rental-import') ||
    initializeApp(
      {
        projectId: config.projectId,
        credential: cert(service),
      },
      'rental-import',
    );
  const db = config.firestoreDatabaseId
    ? getFirestore(app, config.firestoreDatabaseId)
    : getFirestore(app);
  const rows = await searchRentals();
  let added = 0;
  for (const data of rows) {
    const id = createHash('sha256').update(fingerprint(data)).digest('hex');
    try {
      await db
        .collection('wb_imports')
        .doc(id)
        .create({
          state: 'review',
          revision: 0,
          data,
          createdAt: FieldValue.serverTimestamp(),
        });
      added++;
    } catch (e) {
      if ((e as { code?: number }).code !== 6) throw e;
    }
  }
  return { found: rows.length, added };
}

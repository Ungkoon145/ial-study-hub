"""Deletes study-room safety reports older than 90 days (collection 'reports', field 'at' = milliseconds since 1970).
Run by .github/workflows/clean-reports.yml with the FIREBASE_REPORTS_KEY secret. Prints counts only: the repo is public."""
import json, os, sys, time
from google.oauth2 import service_account
from google.cloud import firestore
from google.cloud.firestore_v1.base_query import FieldFilter

KEEP_DAYS = 90
info = json.loads(os.environ['FIREBASE_REPORTS_KEY'])
creds = service_account.Credentials.from_service_account_info(info)
db = firestore.Client(project=info['project_id'], credentials=creds)

cutoff = int((time.time() - KEEP_DAYS * 86400) * 1000)
total = 0
while True:
    docs = list(db.collection('reports').where(filter=FieldFilter('at', '<', cutoff)).limit(400).stream())
    if not docs:
        break
    batch = db.batch()
    for d in docs:
        batch.delete(d.reference)
    batch.commit()
    total += len(docs)
left = sum(1 for _ in db.collection('reports').select([]).stream())
print(f'Deleted {total} report(s) older than {KEEP_DAYS} days. {left} newer report(s) kept.')
sys.exit(0)

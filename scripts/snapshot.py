from datetime import datetime, timezone
from html.parser import HTMLParser
from pathlib import Path
import json, re, sys, unicodedata

SOURCE = 'https://ext-web.yamhillcounty.gov/Roads/status.php'
LABELS = ('plat #', 'action', 'receipt date', 'surveyor')
TITLES = ('Review received digital', 'Review received physical', 'Receive received physical',
 'Review returned digital', 'Review returned by mail', 'Review returned physical', 'Review return physical',
 'Review to Co. Surveyor', 'Review to Co Surveyor', 'Review sent to Co. Surveyor', 'Review sent to Co Surveyor',
 'Review send to Co. Surveyor', 'Review send to Co Surveyor', 'Sent to Co. Surveyor', 'Sent to Co Surveyor',
 'Mylars received', 'Mylar received', 'Mylars submitted / paid', 'Mylars to Planning', 'Mylar to Planning',
  'Mylars to Public Work', 'Mylars to Public Works', 'Mylar to Public Work', 'Mylar to Public Works',
 'Mylar to Assessor', 'Mylars to Assessor', 'Mylar to Assessors', 'Mylars to Assessors', 'Filed')
ACTIONS = {value.lower(): value for value in TITLES}

class StatusTable(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.rows = []
        self.row = self.cell = None
        self.depth = 0
        self.ignore = 0
    def handle_starttag(self, tag, attrs):
        if tag in ('script','style'):
            self.ignore += 1
        if tag == 'table':
            self.depth += 1
        if tag == 'tr' and self.depth == 1:
            self.row = []
        if tag in ('th','td') and self.row is not None and self.depth == 1:
            self.cell = []
            if any(k in ('colspan','rowspan') and v != '1' for k,v in attrs):
                self.cell.append('\N{REPLACEMENT CHARACTER}')
    def handle_data(self, data):
        if self.cell is not None and self.depth == 1 and not self.ignore:
            self.cell.append(data)
    def handle_endtag(self, tag):
        if tag in ('script','style') and self.ignore:
            self.ignore -= 1
        if tag == 'table':
            self.depth -= 1
        if tag in ('th','td') and self.cell is not None and self.depth == 1:
            self.row.append(' '.join(''.join(self.cell).split()))
            self.cell = None
        if tag == 'tr' and self.row is not None and self.depth == 1:
            self.rows.append(self.row)
            self.row = None

def client_name(value):
    # Accept only the designated public client/project name cell, not contact details.
    value = unicodedata.normalize('NFC', value)
    if not value or len(value) > 120 or not any(c.isalpha() for c in value):
        return ''
    if re.search(r'(?<!\d)(?:\d[ ().-]*){7,}(?!\d)|\bwww\.|\bhttp', value, re.I):
        return ''
    allowed = " ,.'’&()-–/#+"
    if not all(c.isalnum() or c in allowed or unicodedata.category(c).startswith('M') for c in value):
        return ''
    return value

def snapshot(raw, now=None):
    parser = StatusTable()
    parser.feed(raw)
    data, problems = [], []
    cols = None
    width = 0
    client_col = None
    for i,row in enumerate(parser.rows, 1):
        keys = [v.lower() for v in row]
        if all(keys.count(key) == 1 for key in LABELS):
            if cols is not None:
                raise ValueError('Multiple status headers: refusing to publish')
            cols, width = [keys.index(key) for key in LABELS], len(row)
            if keys.count("client name") > 1:
                raise ValueError("Ambiguous client name header: refusing to publish")
            client_col = keys.index("client name") if "client name" in keys else None
            continue
        if cols is None or not any(row):
            continue
        if len(row) != width or any('\N{REPLACEMENT CHARACTER}' in val for val in row):
            problems.append(dict(line=i, text='Incomplete status row; not used', plat=''))
            continue
        plat, action, date, surveyor = [row[c] for c in cols]
        if not re.fullmatch(r'(?:[A-Z]{1,6})?\d[\dA-Z .#()/-]{0,29}', plat, re.I|re.ASCII):
            problems.append(dict(line=i, text='Unrecognized record ID; not used', plat=''))
            continue
        key = action.lower()
        label = ACTIONS.get(key, 'Unrecognized review action' if not key or re.search(r'\breview\b|\brecei\w*\b|\b(?:re[cv]\w*|retu\w*)\b.*\b(?:digit\w*|phys\w*|mail)\b',key) else 'Other status')
        if not re.fullmatch(r'(?:\d{4}-\d{1,2}-\d{1,2}|\d{1,2}([/-])\d{1,2}\1\d{4})',date):
            date = ''
        # Only public professional names; exclude phone numbers, email and free-form pasted text.
        surveyor = surveyor if len(surveyor) <= 80 and all(c.isalpha() or c in " ,.'’-&" for c in surveyor) else ''
        client = client_name(row[client_col]) if client_col is not None else ""
        data.append(dict(plat=plat,action=label,rawDate=date,surveyor=surveyor,client=client,line=i))
    if cols is None or not data or len(data) > 10000 or len(problems) > max(3, len(data)//10):
        raise ValueError('Unexpected county response: refusing to replace the prior deployment')
    # Closed projects can be looked up at the county; don't republish their histories.
    filed = {r['plat'].casefold() for r in data if r['action'] == 'Filed'}
    data = [r for r in data if r['plat'].casefold() not in filed]
    if not data:
        raise ValueError('No open-status data found: refusing to publish')
    return dict(data=data, problems=problems, fetchedAt=(now or datetime.now(timezone.utc)).isoformat())

if __name__ == '__main__':
    raw = sys.stdin.buffer.read(1_000_001)
    if len(raw) > 1_000_000:
        sys.exit('County response is larger than expected')
    result = snapshot(raw.decode('utf-8-sig'))
    Path(sys.argv[1]).write_text(json.dumps(result, ensure_ascii=True) + '\n', encoding='utf-8')

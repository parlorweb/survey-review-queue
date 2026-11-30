import json, unittest
from snapshot import snapshot

HEADER='<tr><th>Plat #</th><th>Client Name</th><th>Surveyor</th><th>Action</th><th>Payment</th><th>Receipt Date</th></tr>'
def row(plat, action, surveyor='Sample Surveyor', date='11-30-2026'):
    return f'<tr><td>{plat}</td><td>DO NOT EXPORT</td><td>{surveyor}</td><td>{action}</td><td>SECRET PAYMENT</td><td>{date}</td></tr>'

class Snapshot(unittest.TestCase):
    def test_allowlist_and_filed(self):
        result=snapshot('<table>'+HEADER+row('202601p','Review received digital')+row('202602p','Filed')+row('202603p','secret private note','noreply@example.org')+'</table>')
        self.assertEqual([r['plat'] for r in result['data']],['202601p','202603p'])
        self.assertEqual(result['data'][0]['action'],'Review received digital')
        self.assertEqual(result['data'][1]['surveyor'],'')
        for unexpected in ('DO NOT EXPORT','SECRET PAYMENT','secret private note','example.org'):
            self.assertNotIn(unexpected,json.dumps(result))
    def test_fails_closed(self):
        for body in ('blocked','<table>'+HEADER+'</table>','<table>'+HEADER+HEADER+'</table>'):
            with self.assertRaises(ValueError):snapshot(body)

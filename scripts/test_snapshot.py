import json, unittest
from snapshot import snapshot

HEADER='<tr><th>Plat #</th><th>Client Name</th><th>Surveyor</th><th>Action</th><th>Payment</th><th>Receipt Date</th></tr>'
def row(plat, action, surveyor='Sample Surveyor', date='11-30-2026', client='Example Ridge Phase 2'):
    return f'<tr><td>{plat}</td><td>{client}</td><td>{surveyor}</td><td>{action}</td><td>SECRET PAYMENT</td><td>{date}</td></tr>'

class Snapshot(unittest.TestCase):
    def test_allowlist_and_filed(self):
        result=snapshot('<table>'+HEADER+row('202601p','Review received digital')+row('202602p','Filed',client='Closed Name Not Exported')+row('202603p','secret private note','noreply@example.org',client='Client (503) 555-0199')+'</table>')
        self.assertEqual([r['plat'] for r in result['data']],['202601p','202603p'])
        self.assertEqual(result['data'][0]['action'],'Review received digital')
        self.assertEqual(result['data'][1]['surveyor'],'')
        self.assertEqual(result['data'][0]['client'],'Example Ridge Phase 2')
        self.assertEqual(result['data'][1]['client'],'')
        for unexpected in ('Closed Name Not Exported','SECRET PAYMENT','secret private note','example.org','555-0199'):
            self.assertNotIn(unexpected,json.dumps(result))
    def test_only_explicit_client_column(self):
        for heading in ('Owner', 'Note', 'Unrecognized'):
            data=snapshot('<table>'+HEADER.replace('Client Name',heading)+row('202601p','Review received digital')+'</table>')['data']
            self.assertEqual(data[0]['client'],'')
        header=HEADER.replace('<th>Payment</th>','<th>Client Name</th>')
        with self.assertRaises(ValueError):
            snapshot('<table>'+header+row('202601p','Review received digital')+'</table>')

    def test_contact_details_excluded(self):
        for client in ('Pat client@example.org','Pat www.example.org','Pat 503.555.0199'):
            data=snapshot('<table>'+HEADER+row('202601p','Review received digital',client=client)+'</table>')['data']
            self.assertEqual(data[0]['client'],'')
        data=snapshot('<table>'+HEADER+row('202601p','Review received digital',client='García &amp; Sons – Phase 2')+'</table>')['data']
        self.assertEqual(data[0]['client'],'García & Sons – Phase 2')

    def test_fails_closed(self):
        for body in ('blocked','<table>'+HEADER+'</table>','<table>'+HEADER+HEADER+'</table>'):
            with self.assertRaises(ValueError):snapshot(body)

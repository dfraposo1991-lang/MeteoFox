"""Offline tests with synthetic account, IDs, response shapes and token."""
import hashlib
import unittest
from unittest.mock import patch
from read_token_guard import validate_read_token, ReadTokenError
ACCOUNT="a"*32
PROD="11111111-1111-1111-1111-111111111111"
FIX="22222222-2222-2222-2222-222222222222"
TOKEN="synthetic-read-only-token-not-real"

class Transport:
    def __init__(self):
        self.calls=[]
        self.write_accept=False
        self.bad_meta=False
        self.expire=False
        self.inconclusive=False
    def __call__(self,account,token,method,path,sql):
        self.calls.append((method,path,sql))
        assert account==ACCOUNT and token==TOKEN
        if method=="GET":
            db=path.split("/")[-1]
            return 200,{"success":True,"result":{"uuid":db,"jurisdiction":"eu","name":("wrong" if self.bad_meta else ("meteofox-analytics-eu" if db==PROD else "meteofox-analytics-fixture-eu"))}}
        if sql.startswith("SELECT"):
            if self.expire and any("UPDATE" in (x[2] or "") for x in self.calls):
                return 401,{"success":False}
            return 200,{"success":True,"result":[{"success":True,"results":[{"read_ok":1}]}]}
        if sql.startswith("UPDATE"):
            assert path=="/d1/database/"+FIX+"/query"
            assert sql=="UPDATE daily_budget SET mutations=mutations WHERE 0"
            if self.write_accept:return 200,{"success":True,"result":[{"success":True,"meta":{"changes":0}}]}
            if self.inconclusive:return 500,{"success":False,"errors":[{"message":"internal server error"}]}
            return 403,{"success":False,"errors":[{"message":"not authorized"}]}
        raise AssertionError("Unexpected statement")

class Tests(unittest.TestCase):
    def validate(self,t,**kwargs):
        with patch("read_token_guard.ACCOUNT_HASH",hashlib.sha256(ACCOUNT.encode()).hexdigest()):
            return validate_read_token(kwargs.get("account",ACCOUNT),kwargs.get("prod",PROD),kwargs.get("fixture",FIX),TOKEN,t)
    def test_read_only(self):
        t=Transport()
        self.assertTrue(self.validate(t))
        updates=[x for x in t.calls if (x[2] or "").startswith("UPDATE")]
        self.assertEqual(len(updates),1)
        self.assertIn(FIX,updates[0][1])
        self.assertEqual(len([x for x in t.calls if (x[2] or "").startswith("SELECT")]),4)
    def test_write_capable(self):
        t=Transport();t.write_accept=True
        with self.assertRaisesRegex(ReadTokenError,"can execute writes"):self.validate(t)
    def test_wrong_metadata(self):
        t=Transport();t.bad_meta=True
        with self.assertRaises(ReadTokenError):self.validate(t)
        self.assertFalse(any(x[2] and x[2].startswith("UPDATE") for x in t.calls))
    def test_expired_or_ambiguous(self):
        for attr in ("expire","inconclusive"):
            t=Transport();setattr(t,attr,True)
            with self.assertRaises(ReadTokenError):self.validate(t)
    def test_wrong_scope(self):
        t=Transport()
        for opts in ({"account":"b"*32},{"fixture":PROD}):
            with self.assertRaises(ReadTokenError):self.validate(t,**opts)
        self.assertEqual(t.calls,[])

if __name__=="__main__":unittest.main()

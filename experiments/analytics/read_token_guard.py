"""Validate an account-scoped D1 Read token locally before DPAPI storage.

No credentials stored, printed or returned. Positive reads on both exact EU
databases, then a no-op UPDATE ONLY on the synthetic fixture; acceptance of
even the no-op means reject. Failure/ambiguity means reject. This test does not
prove the token has no permissions on other products/accounts: owner must
create it with only D1 Read and only the dedicated analytics account.
"""
import hashlib
import json
import re
import urllib.error
import urllib.request

ACCOUNT_HASH="ea61a04dcec84d4316e5857a1415df2d8e08812d7a2bf2f74883b0791b3fb180"
UUID=re.compile(r"[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}",re.I)

class ReadTokenError(RuntimeError):pass

def request(account,token,method,path,sql=None):
    if not path.startswith("/d1/database/") or ".." in path:raise ReadTokenError("Invalid internal D1 path")
    url="https://api.cloudflare.com/client/v4/accounts/"+account+path
    body=None if sql is None else json.dumps({"sql":sql,"params":[]}).encode()
    req=urllib.request.Request(url,data=body,method=method,headers={"Authorization":"Bearer "+token,
        "Content-Type":"application/json","User-Agent":"MeteoFoxControl/4.7 (+https://meteofox.pt)"})
    class NoRedirect(urllib.request.HTTPRedirectHandler):
        def redirect_request(self,*args,**kwargs):return None
    try:
        try:
            response=urllib.request.build_opener(NoRedirect).open(req,timeout=10)
        except urllib.error.HTTPError as error:
            response=error
        with response:
            status=response.code
            raw=response.read(256*1024+1)
        if len(raw)>256*1024:raise ReadTokenError("Unexpected D1 response size")
        result=json.loads(raw)
        if not isinstance(result,dict):raise ReadTokenError("Unexpected D1 response")
        return status,result
    except ReadTokenError:raise
    except Exception:raise ReadTokenError("D1 verification unavailable; token not accepted") from None

def validate_read_token(account,production_db,fixture_db,token,transport=request):
    """Return True only after confirming positive reads and explicit refusal of fixture write."""
    account=account.strip().lower()
    if (not re.fullmatch(r"[a-f0-9]{32}",account) or
        hashlib.sha256(account.encode()).hexdigest()!=ACCOUNT_HASH):
        raise ReadTokenError("Not the verified MeteoFox Analytics account")
    if (not isinstance(production_db,str) or not isinstance(fixture_db,str) or
        not UUID.fullmatch(production_db) or not UUID.fullmatch(fixture_db) or
        production_db.lower()==fixture_db.lower()):
        raise ReadTokenError("Distinct production and fixture database IDs required")
    if not isinstance(token,str) or len(token)<20 or len(token)>512 or any(c.isspace() for c in token):
        raise ReadTokenError("Invalid D1 Read token format")
    def meta(db,expected):
        status,value=transport(account,token,"GET","/d1/database/"+db,None)
        result=value.get("result") or {}
        if status!=200 or value.get("success") is not True or result.get("uuid")!=db or result.get("name")!=expected or result.get("jurisdiction")!="eu":
            raise ReadTokenError("D1 account/database metadata failed verification")
    def read(db):
        status,value=transport(account,token,"POST","/d1/database/"+db+"/query","SELECT 1 AS read_ok")
        try:
            item=value["result"][0]
            accepted=status==200 and value.get("success") is True and item.get("success") is True and item["results"][0]["read_ok"]==1
        except (KeyError,IndexError,TypeError,AttributeError):accepted=False
        if not accepted:raise ReadTokenError("Positive D1 read test failed")
    meta(production_db,"meteofox-analytics-eu")
    meta(fixture_db,"meteofox-analytics-fixture-eu")
    read(production_db);read(fixture_db)
    # This never changes any row even if token is unexpectedly write-capable.
    status,value=transport(account,token,"POST","/d1/database/"+fixture_db+"/query",
        "UPDATE daily_budget SET mutations=mutations WHERE 0")
    if 200<=status<300 and value.get("success") is True:
        raise ReadTokenError("Token can execute writes; create a D1 Read-only token")
    # Require explicit permission/readonly denial; do not mistake generic errors for safety.
    messages=" ".join(str(item.get("message","")) for item in (value.get("errors") or []) if isinstance(item,dict)).lower()
    explicit=status in (401,403) or (value.get("success") is False and any(word in messages for word in
        ("read-only","readonly","read only","not authorized","unauthorized","permission denied","insufficient permission","forbidden")))
    if not explicit:raise ReadTokenError("Write test inconclusive; token not accepted")
    # A token expiring between the SELECT and UPDATE is not proof of read-only access.
    read(production_db);read(fixture_db)
    return True

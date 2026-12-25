import copy
import unittest
from check_stable_release import PREFIX, validate


def asset(name):
    return {'name': name, 'state': 'uploaded', 'browser_download_url': PREFIX + name}


class StableReleaseTests(unittest.TestCase):
    def setUp(self):
        self.release = {'tag_name': 'android-stable', 'draft': False, 'prerelease': False,
                        'assets': [asset('MeteoFox-1.0.3-c4.apk'), asset('MeteoFox-1.0.1-c2.apk')]}

    def test_new_candidate(self):
        validate(self.release, '1.0.4', '5')

    def test_no_reused_or_malformed_version(self):
        for version, code in [('1.0.3', '5'), ('1.0.4', '4'), ('1.0.4', '05'),
                              ('1.0.4', '2147483648'), ('1.0.4;echo 1', '5')]:
            with self.subTest(version=version, code=code), self.assertRaises(ValueError):
                validate(self.release, version, code)

    def test_newer_asset_blocks_stale_candidate(self):
        self.release['assets'].append(asset('MeteoFox-1.1.0-c6.apk'))
        with self.assertRaises(ValueError):
            validate(self.release, '1.0.4', '5')

    def test_ambiguous_stable_codes(self):
        self.release['assets'].append(asset('MeteoFox-1.0.2-c4.apk'))
        with self.assertRaises(ValueError):
            validate(self.release, '1.0.4', '5')

    def test_missing_or_untrusted_release(self):
        cases = [dict(self.release, draft=True), dict(self.release, prerelease=True),
                 dict(self.release, tag_name='android-beta'), dict(self.release, assets=[])]
        untrusted = copy.deepcopy(self.release)
        for a in untrusted['assets']:
            a['browser_download_url'] = 'https://example.test/' + a['name']
        cases.append(untrusted)
        for case in cases:
            with self.assertRaises(ValueError):
                validate(case, '1.0.4', '5')


if __name__ == '__main__':
    unittest.main()

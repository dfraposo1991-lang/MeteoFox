import copy
import unittest
from pathlib import Path
import yaml
from scripts.ifs_publish_guard import check, cycle, PRODUCTS
from scripts.ecmwf_watchdog import active_run

OLD = "2026-12-22T00:00:00Z"
NEW = "2026-12-22T06:00:00Z"


class PublicationTests(unittest.TestCase):
    def setUp(self):
        self.live = dict(main=OLD, archive=OLD, products={
            name: dict(cycle_utc=OLD, missing_frames=0, status="new",
                       region_b_cycle_utc=OLD if name == "rain" else None)
            for name in PRODUCTS})
        self.package = copy.deepcopy(self.live)

    def test_optional_product_lost_or_partial(self):
        for name in ("cloud_rgb", "temperature", "k_index", "snow"):
            for bad in (dict(status="unavailable"), dict(cycle_utc=NEW, missing_frames=1)):
                package = copy.deepcopy(self.live)
                package["products"][name] = bad
                with self.assertRaises(ValueError):
                    check(package, self.live)

    def test_older_package_finishing_late(self):
        for key in ("main", "archive"):
            with self.assertRaises(ValueError):
                check(self.package, dict(self.live, **{key: NEW}))
        self.live["products"]["temperature"]["cycle_utc"] = NEW
        with self.assertRaises(ValueError):
            check(self.package, self.live)

    def test_overlay_transition_and_retained_optional(self):
        rain = self.package["products"]["rain"]
        rain["region_b_cycle_utc"] = None
        with self.assertRaises(ValueError):
            check(self.package, self.live)
        self.package["main"] = rain["cycle_utc"] = NEW
        self.package["products"]["snow"]["status"] = "retained"
        check(self.package, self.live)
        rain["region_b_cycle_utc"] = NEW
        check(self.package, self.live)

    def test_area_transition_is_monotonic(self):
        a,b=self.live["products"]["rain"],self.package["products"]["rain"]
        a["area_geometry"]="a2"; b["area_geometry"]="a3"
        check(self.package,self.live)
        a["area_geometry"]="a3"; b["area_geometry"]="a2"
        with self.assertRaises(ValueError): check(self.package,self.live)
        a["area_geometry"]="a2"; b["area_geometry"]="legacy"
        with self.assertRaises(ValueError): check(self.package,self.live)

    def test_new_a_bypasses_only_an_older_b(self):
        b = dict(head_branch="main", status="in_progress",
                 display_title="MeteoFox | Completar Área B · " + OLD)
        a = dict(b, display_title="MeteoFox | ECMWF antecipado 0,25°")
        target = (cycle(NEW), False)
        self.assertIsNone(active_run([b]))
        self.assertIsNone(active_run([b], target))
        self.assertEqual(active_run([b, a], target), a)
        self.assertEqual(active_run([b], (cycle(OLD), False)), b)
        self.assertEqual(active_run([b], (cycle(NEW), True)), b)

    def test_all_deployments_share_lock_and_guard(self):
        for name in ("site", "ecmwf", "recover_pages"):
            workflow = yaml.safe_load(Path(f".github/workflows/meteofox_{name}.yml").read_text())
            jobs = workflow["jobs"]
            if name == "ecmwf":
                self.assertIn("inputs.area_b_retry", jobs["gerar"]["concurrency"]["group"])
            publish = jobs["publicar"]
            lock = publish.get("concurrency", workflow.get("concurrency"))
            self.assertEqual(lock["group"], "meteofox-pages")
            self.assertIn("ifs_package", jobs["preparar"]["outputs"])
            for i, step in enumerate(publish["steps"]):
                if "deploy-pages" in step.get("uses", ""):
                    self.assertIn("ifs_publish_guard.py", publish["steps"][i-1]["run"])

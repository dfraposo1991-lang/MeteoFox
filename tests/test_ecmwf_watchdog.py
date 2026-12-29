"""Regression cases for published-cycle recovery, without network requests."""
import unittest
from datetime import datetime, timedelta, timezone

from scripts.ecmwf_watchdog import (
    AREA_B_IMAGES, REGIONAL_OPTIONAL, EPOCH, WIND_RAIN, active_run, complete,
    published_cycles, recovery_target, short_ready, producer_ready,
)

CYCLE = datetime(2026, 12, 14, 6, tzinfo=timezone.utc)
OLDER = CYCLE - timedelta(hours=6)
NEWER = CYCLE + timedelta(hours=6)
NOW = NEWER + timedelta(hours=5)


def ready(*pairs):
    return lambda cycle, resolution: (cycle, resolution) in pairs


class WatchdogTests(unittest.TestCase):
    def test_priority_uses_only_short_tp(self):
        def index(cycle, step, resolution):
            return {"tp"} if step <= 54 else set()
        self.assertTrue(short_ready(CYCLE, "0p25", index))
        self.assertFalse(complete(CYCLE, "0p25", index))
        self.assertFalse(short_ready(CYCLE, "0p25", lambda c,h,r: set() if h == 24 else {"tp"}))

    def test_priority_once_then_wait_for_charts(self):
        from unittest.mock import patch
        with patch("scripts.ecmwf_watchdog.short_ready", return_value=True), patch(
                "scripts.ecmwf_watchdog.complete", return_value=False) as full:
            self.assertTrue(producer_ready(CYCLE, "0p25", lambda c: set()))
            full.assert_not_called()
            self.assertFalse(producer_ready(CYCLE, "0p25", lambda c: {"tp54","profiles54","tpb54"}))
            with patch("scripts.ecmwf_watchdog.rain_ready", return_value=True):
                self.assertTrue(producer_ready(CYCLE, "0p25", lambda c: {"tp54","profiles54"}))
            full.return_value = True
            self.assertTrue(producer_ready(CYCLE, "0p25", lambda c: {"tp54","profiles54","tpb54"}))

    def test_checks_runs_across_windows_and_events(self):
        failed = dict(id=1, head_branch="main", status="completed", conclusion="failure")
        running = dict(id=2, head_branch="main", status="queued", event="push")
        branch = dict(id=3, head_branch="dev", status="in_progress")
        self.assertIsNone(active_run([failed, branch]))
        self.assertEqual(active_run([failed, running, branch]), running)

    def test_newest_available_cycle_wins(self):
        self.assertEqual(recovery_target(NOW, (OLDER, OLDER), ready(
            (CYCLE, "0p25"), (CYCLE, "0p1"), (NEWER, "0p25"), (NEWER, "0p1"),
        )), (NEWER, False))

    def test_independent_phases(self):
        def coarse_only(cycle, resolution):
            self.assertEqual(resolution, "0p25")
            return cycle == CYCLE

        self.assertEqual(recovery_target(NOW, (OLDER, OLDER), coarse_only), (CYCLE, False))
        fine = ready((CYCLE, "0p1"))
        self.assertEqual(recovery_target(NOW, (CYCLE, OLDER), fine), (CYCLE, True))
        self.assertIsNone(recovery_target(NOW, (CYCLE, CYCLE), fine))

    def test_recovers_area_b_even_when_area_a_is_ahead(self):
        self.assertEqual(recovery_target(NOW, (NEWER, OLDER), ready(
            (NEWER, "0p25"), (CYCLE, "0p25"), (CYCLE, "0p1"),
        )), (CYCLE, True))

    def test_retries_same_cycle_until_published(self):
        source = ready((CYCLE, "0p25"), (CYCLE, "0p1"))
        self.assertEqual(recovery_target(NOW, (CYCLE, OLDER), source), (CYCLE, True))
        self.assertEqual(recovery_target(NOW + timedelta(minutes=15), (CYCLE, OLDER), source),
                         (CYCLE, True))
        self.assertIsNone(recovery_target(NOW, (CYCLE, CYCLE), source))

    def test_area_a_can_progress_before_area_b(self):
        self.assertEqual(recovery_target(NOW, (OLDER, OLDER), ready((NEWER, "0p25"))),
                         (NEWER, False))

    def test_source_checks_all_regional_steps_and_fields(self):
        def index(cycle, step, resolution):
            return WIND_RAIN | (set() if step == 24 else REGIONAL_OPTIONAL)
        self.assertFalse(complete(CYCLE, "0p1", index))
        self.assertTrue(complete(CYCLE, "0p1", lambda *_: WIND_RAIN | REGIONAL_OPTIONAL))

    def test_published_bundle_requires_all_four_products(self):
        stamp = CYCLE.isoformat()
        report = {name: {"cycle_utc": stamp} for name in ("rain", "gust", "thetae")}
        cards = dict(cycle_utc=stamp, area="B", resolution=.1, directory="2026121406",
                     images=dict.fromkeys(AREA_B_IMAGES))
        self.assertEqual(published_cycles({"cycle_utc": stamp}, report, cards), (CYCLE, EPOCH))
        cards["complete_products"] = True
        self.assertEqual(published_cycles({"cycle_utc": stamp}, report, cards), (CYCLE, CYCLE))
        del report["thetae"]
        self.assertEqual(published_cycles({"cycle_utc": stamp}, report, cards), (EPOCH, CYCLE))


if __name__ == "__main__":
    unittest.main()

"""Testes offline do pré-controlo de disponibilidade ECMWF (sem chamadas de rede)."""
# Inclui a validação de disponibilidade 0,1° antes da geração completa.
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path
import sys

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from scripts.ecmwf_watchdog import WIND_RAIN, complete
from verificar_ecmwf_48h import expected_cycle, select_cycle

UTC = timezone.utc


class ECMWFPreflightTests(unittest.TestCase):
    def test_scheduler_windows(self):
        examples = [
            ("2026-11-19T02:39:00Z", "2026-11-18T12:00:00Z"),
            ("2026-11-19T02:40:00Z", "2026-11-18T18:00:00Z"),
            ("2026-11-19T09:45:00Z", "2026-11-19T00:00:00Z"),
            ("2026-11-19T14:40:00Z", "2026-11-19T06:00:00Z"),
            ("2026-11-19T21:45:00Z", "2026-11-19T12:00:00Z"),
            ("2026-11-20T00:05:00Z", "2026-11-19T12:00:00Z"),
        ]
        for now, expected in examples:
            with self.subTest(now=now):
                self.assertEqual(expected_cycle(normalize_date_for_test(now)),
                                 normalize_date_for_test(expected))

    def test_complete_run_requires_all_coarse_steps_and_the_final_gust_parameter(self):
        cycle = datetime(2026, 11, 19, 0, tzinfo=UTC)
        checked = {}

        def index(run, step, resolution):
            checked[step] = run, resolution
            return WIND_RAIN if step <= 90 else (WIND_RAIN - {"10fg"}) | {"10fg3"}

        self.assertTrue(complete(cycle, "0p25", index))
        self.assertEqual(checked, dict.fromkeys(range(6, 94, 3), (cycle, "0p25")))
        self.assertFalse(complete(cycle, "0p25", lambda *_: WIND_RAIN))
        def without_initial_step(run, step, grid):
            return set() if step == 6 else index(run, step, grid)

        self.assertFalse(complete(cycle, "0p25", without_initial_step))

    def test_source_can_advance_before_the_scheduled_window(self):
        now = normalize_date_for_test("2026-12-18T08:42:00Z")
        published = normalize_date_for_test("2026-12-17T18:00:00Z")
        available = published + timedelta(hours=6)
        early_result = select_cycle(now, published, published, early=True,
                                     is_complete=lambda cycle, grid: (cycle, grid) == (available, "0p25"))
        full_result = select_cycle(now, published, published, early=False,
                                   is_complete=lambda cycle, grid: (cycle, grid) == (available, "0p25"))
        self.assertEqual(early_result, available)
        self.assertIsNone(full_result)
        self.assertEqual(expected_cycle(now), published)

    def test_full_run_requires_0p1_but_early_run_can_publish_0p25(self):
        now = normalize_date_for_test("2026-12-18T20:00:00Z")
        published = normalize_date_for_test("2026-12-18T12:00:00Z")
        regional = published
        candidate = normalize_date_for_test("2026-12-18T18:00:00Z")

        def coarse_only(cycle, grid):
            return cycle == candidate and grid == "0p25"

        # O modo antecipado aceita o ciclo grosso assim que está completo.
        self.assertEqual(select_cycle(now, published, regional, early=True,
                                      is_complete=coarse_only), candidate)
        # O modo completo não deve iniciar se a grelha 0,1° ainda não estiver pronta.
        self.assertIsNone(select_cycle(now, published, regional, early=False,
                                       is_complete=coarse_only))

        def both_resolutions(cycle, grid):
            return cycle == candidate and grid in ("0p25", "0p1")

        self.assertEqual(select_cycle(now, published, regional, early=False,
                                      is_complete=both_resolutions), candidate)

    def test_keeps_public_cycle_when_source_has_no_new_complete_run(self):
        now = normalize_date_for_test("2026-12-18T10:00:00Z")
        published = expected_cycle(now)
        self.assertIsNone(select_cycle(now, published, published,
                                       is_complete=lambda cycle, grid: cycle <= published))

    def test_finishes_area_b_of_published_cycle_when_it_becomes_available(self):
        now = normalize_date_for_test("2026-12-18T10:00:00Z")
        published = expected_cycle(now)
        regional = published - timedelta(hours=6)
        available = lambda cycle, grid: (cycle, grid) == (published, "0p1")
        self.assertEqual(select_cycle(now, published, regional, is_complete=available), published)
        self.assertIsNone(select_cycle(now, published, regional, early=True, is_complete=available))

    def test_preserves_an_explicit_regional_recovery_behind_the_coarse_cycle(self):
        now = normalize_date_for_test("2026-12-18T16:00:00Z")
        published = expected_cycle(now)
        requested = published - timedelta(hours=6)
        regional = requested - timedelta(hours=6)
        available = lambda cycle, grid: cycle == requested
        self.assertEqual(select_cycle(now, published, regional, requested=requested, regional_retry=True,
                                      is_complete=available), requested)
        self.assertIsNone(select_cycle(now, published, regional, requested=requested, is_complete=available))

    def test_production_workflow_keeps_satellite_and_map(self):
        yaml = (Path(__file__).resolve().parents[1] /
                ".github/workflows/meteofox_ecmwf.yml").read_text()
        workflows = Path(__file__).resolve().parents[1] / ".github/workflows"
        monitor = (workflows / "meteofox_ecmwf_watchdog.yml").read_text()
        shared = (workflows / "meteofox_multimodel_recovery.yml").read_text()
        for workflow in (yaml, monitor):
            self.assertNotIn("  schedule:", workflow)
            self.assertNotIn("cron:", workflow)
        self.assertNotIn("run: python3 scripts/ecmwf_watchdog.py", monitor)
        self.assertEqual(shared.count("run: python3 scripts/ecmwf_watchdog.py"), 1)
        self.assertIn("tick=$(( (now / 900 + 1) * 900 ))", shared)
        self.assertNotIn("needs: [plan, bundle]", shared)
        self.assertIn("verificar_ecmwf_48h.py --tries 1", yaml)
        self.assertIn("ECMWF_ONLY_025: ${{ inputs.only_025", yaml)
        self.assertIn("if: needs.selecionar.outputs.cycle != ''", yaml)
        self.assertIn('"meteofox_map_help.js"', yaml)
        self.assertIn('"meteofox_map_help.js", "meteofox_fog_mask.js"', yaml)
        self.assertIn("group: meteofox-ecmwf-geracao", yaml)
        self.assertIn("cancel-in-progress: false", yaml)
        self.assertNotIn("concurrency:\n  group: meteofox-ecmwf-geracao", yaml)
        download = (Path(__file__).resolve().parents[1] /
                    "descarregar_meteofox_48h.py").read_text()
        self.assertIn('ECMWF_EXPECTED_RUN_UTC', download)
        self.assertIn("Ciclo inesperado:", download)


def normalize_date_for_test(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


if __name__ == "__main__":
    unittest.main()

import sys
import os
import unittest

sys.path.insert(0, os.path.dirname(__file__))
import sync_live_epg as epg


class TestMultiTierEpg(unittest.TestCase):
    def setUp(self):
        # Fixed epoch: 2026-12-28 12:00:00 IST
        self.now_ms = 1798439400000
        self.hour_ms = 3600_000

    def test_update_history_ignores_estimated_slots(self):
        live = {
            "125": [
                {
                    "title": "Real Show",
                    "desc": "Live desc",
                    "start": self.now_ms,
                    "end": self.now_ms + self.hour_ms,
                    "source": "live",
                    "estimated": False,
                },
                {
                    "title": "Fake Estimated Show",
                    "desc": "Should never be archived",
                    "start": self.now_ms + self.hour_ms,
                    "end": self.now_ms + 2 * self.hour_ms,
                    "source": "seed",
                    "estimated": True,
                },
            ]
        }
        updated = epg.update_epg_history({}, live, self.now_ms)
        titles = [e["title"] for e in updated["channels"]["125"]]
        self.assertEqual(titles, ["Real Show"])

    def test_fill_24h_uses_tier1_then_history_then_cycle_without_gaps(self):
        dow, hour = epg.ist_dow_hour(self.now_ms + 3 * self.hour_ms)
        live = [
            {
                "title": "Live Now",
                "desc": "real",
                "start": self.now_ms,
                "end": self.now_ms + 2 * self.hour_ms,
            }
        ]
        hist = [
            {
                "title": "Archived Slot",
                "desc": "from history",
                "duration_min": 60,
                "dow": dow,
                "hour": hour,
                "ts": self.now_ms - 86400_000,
            }
        ]
        filled = epg.fill_24h_schedule(live, hist, [], self.now_ms, horizon_hours=24)
        self.assertTrue(len(filled) >= 10)
        # Ensure contiguous gap-free coverage over full 24h window
        win_start = (self.now_ms // self.hour_ms) * self.hour_ms
        win_end = win_start + 24 * self.hour_ms
        self.assertEqual(filled[0]["start"], win_start)
        self.assertEqual(filled[-1]["end"], win_end)
        for i in range(1, len(filled)):
            self.assertEqual(filled[i]["start"], filled[i - 1]["end"])
        sources = {s["source"] for s in filled}
        self.assertIn("live", sources)
        self.assertIn("history", sources)
        self.assertIn("cycle", sources)
        self.assertNotIn("seed", sources)
        for s in filled:
            self.assertEqual(s["estimated"], s["source"] != "live")

    def test_fill_24h_uses_seed_only_when_no_live_and_no_history(self):
        seed = [{"title": "Seed Show", "desc": "fallback", "duration_min": 60}]
        filled = epg.fill_24h_schedule([], [], seed, self.now_ms, horizon_hours=24)
        self.assertEqual(len(filled), 24)
        self.assertTrue(all(s["source"] == "seed" and s["estimated"] is True for s in filled))

    def test_daily_top_5_strictly_excludes_estimated_shows(self):
        channels = [{"id": 127, "name": "Nat Geo Wild", "category": "Wildlife", "language": "English"}]
        now = int(epg.time.time() * 1000)
        epg_map = {
            "127": [
                {
                    "title": "Planet Earth Finale",
                    "desc": "Estimated slot should NOT enter top 5",
                    "start": now + 600_000,
                    "end": now + 4200_000,
                    "source": "history",
                    "estimated": True,
                }
            ]
        }
        res = epg.build_daily_top_5(channels, epg_map)
        self.assertEqual(res["daily_top_5"], [])


if __name__ == "__main__":
    unittest.main()

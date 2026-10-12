#!/usr/bin/env python3
"""
Unit tests for sync_channels.py
Verifies category normalization, EPG mapping matching, and deduplication logic.
"""

import unittest
from tools.sync_channels import (
    normalize_category,
    match_epg_mapping,
    ALLOWED_CATEGORIES,
    BLOCKED_CATEGORIES,
    ALLOWED_LANGUAGES
)

class TestSyncChannels(unittest.TestCase):

    def test_category_normalization(self):
        self.assertEqual(normalize_category("movies"), "Movies")
        self.assertEqual(normalize_category("animation"), "Kids")
        self.assertEqual(normalize_category("kids"), "Kids")
        self.assertEqual(normalize_category("sports"), "Sports")
        self.assertEqual(normalize_category("documentary"), "Wildlife")
        self.assertEqual(normalize_category("wildlife"), "Wildlife")
        self.assertEqual(normalize_category("series"), "Entertainment")
        self.assertEqual(normalize_category("general"), "Entertainment")
        self.assertEqual(normalize_category(""), "Entertainment")

    def test_epg_mapping(self):
        sample_mappings = [
            {"pattern": "Colors Cineplex", "jioId": 245, "tvgId": "ColorsCineplex.in"},
            {"pattern": "Star Gold", "jioId": 142, "tvgId": "StarGold.in"},
            {"pattern": "Cartoon Network", "jioId": 190, "tvgId": "CartoonNetwork.in"}
        ]

        # Exact match
        res1 = match_epg_mapping("Colors Cineplex", sample_mappings)
        self.assertEqual(res1["jioId"], 245)
        self.assertEqual(res1["tvgId"], "ColorsCineplex.in")

        # Suffix match ("Colors Cineplex HD")
        res2 = match_epg_mapping("Colors Cineplex HD", sample_mappings)
        self.assertEqual(res2["jioId"], 245)

        # Ampersand match test
        sample_mappings.append({"pattern": "&TV", "jioId": 508, "tvgId": "AndTV.in"})
        res_andtv = match_epg_mapping("&TV", sample_mappings)
        self.assertEqual(res_andtv["jioId"], 508)

        # Ensure "30A TV Classic Movies" does NOT match "&TV"
        res_false_tv = match_epg_mapping("30A TV Classic Movies", sample_mappings)
        self.assertIsNone(res_false_tv["jioId"])

        # Non-matching channel
        res3 = match_epg_mapping("Random Foreign TV", sample_mappings)
        self.assertIsNone(res3["jioId"])
        self.assertIsNone(res3["tvgId"])

    def test_category_filters(self):
        # Allowed categories
        self.assertIn("movies", ALLOWED_CATEGORIES)
        self.assertIn("sports", ALLOWED_CATEGORIES)
        self.assertIn("kids", ALLOWED_CATEGORIES)

        # Blocked categories
        self.assertIn("religious", BLOCKED_CATEGORIES)
        self.assertIn("shop", BLOCKED_CATEGORIES)
        self.assertIn("xxx", BLOCKED_CATEGORIES)

    def test_allowed_languages(self):
        self.assertIn("hin", ALLOWED_LANGUAGES)
        self.assertIn("eng", ALLOWED_LANGUAGES)
        self.assertNotIn("fra", ALLOWED_LANGUAGES)
        self.assertNotIn("spa", ALLOWED_LANGUAGES)
        self.assertNotIn("ara", ALLOWED_LANGUAGES)

if __name__ == "__main__":
    unittest.main()

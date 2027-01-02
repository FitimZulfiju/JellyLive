"""Run with: python scripts/changelog_test.py"""
import unittest

import changelog

ENTRY = f"- **{changelog.PLACES[0]}:** Something." if changelog.PLACES else "- Something."
TEXT = f"# Changelog\n\nIntro.\n\n## Unreleased\n\n### Added\n\n{ENTRY}\n\n## v1.9.0 (2027-01-01)\n\n### Fixed\n\n{ENTRY}\n"


class ChangelogTest(unittest.TestCase):
    def assert_refused(self, text, part):
        with self.assertRaisesRegex(changelog.ChangelogError, part):
            changelog.check(text, "1.9.0")

    def test_the_file_of_this_repo_is_valid(self):
        changelog.check(changelog.CHANGELOG.read_text(encoding="utf-8"), changelog.current_version())

    def test_release_moves_the_unreleased_entries(self):
        new = changelog.release(TEXT, "1.10.0", "2027-02-03")
        self.assertIn(f"## Unreleased\n\n## v1.10.0 (2027-02-03)\n\n### Added\n\n{ENTRY}\n\n## v1.9.0", new)
        self.assertTrue(new.startswith("# Changelog\n\nIntro.\n\n## Unreleased"))
        self.assertEqual(changelog.show(new, "1.10.0"), f"### Added\n\n{ENTRY}")
        changelog.check(new, "1.10.0")

    def test_release_stops_without_entries(self):
        new = changelog.release(TEXT, "1.10.0", "2027-02-03")
        with self.assertRaisesRegex(changelog.ChangelogError, "Nothing under"):
            changelog.release(new, "1.11.0", "2027-02-04")
        with self.assertRaisesRegex(changelog.ChangelogError, "already"):
            changelog.release(TEXT, "1.9.0", "2027-02-04")

    def test_show_stops_for_an_unknown_version(self):
        with self.assertRaisesRegex(changelog.ChangelogError, "no entries"):
            changelog.show(TEXT, "1.10.0")

    def test_mistakes_are_found(self):
        changelog.check(TEXT, "1.9.0")
        self.assert_refused(TEXT.replace("### Added", "### News"), "not one of")
        self.assert_refused(TEXT.replace("(2027-01-01)", ""), "should look like")
        self.assert_refused(TEXT.replace("## Unreleased\n", ""), "neither|first part")
        self.assert_refused(TEXT.replace(f"### Fixed\n\n{ENTRY}", "### Fixed"), "has no entries")
        self.assert_refused(TEXT + f"\n## v1.10.0 (2027-02-03)\n\n### Added\n\n{ENTRY}\n", "must not come after")
        self.assert_refused(TEXT.replace("v1.9.0", "v1.8.0"), "has no part")

    @unittest.skipUnless(changelog.PLACES, "entries have no place here")
    def test_every_entry_says_where_it_applies(self):
        self.assert_refused(TEXT.replace(ENTRY, "- Something.", 1), "should start with")
        self.assert_refused(TEXT.replace(ENTRY, "- **Toaster:** Something.", 1), "should start with")


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""Keeps CHANGELOG.md in order. The release workflow takes the release text from it.

  python scripts/changelog.py check              Is the file valid, and does the current version have a part?
  python scripts/changelog.py release 1.2.3      Give everything under "Unreleased" this version and today's date
  python scripts/changelog.py show 1.2.3         Print the entries of one version
"""
import datetime
import pathlib
import re
import sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
CHANGELOG = ROOT / "CHANGELOG.md"

# Where the current version of the project is written.
VERSION_FILE = ROOT / "build.yaml"
VERSION_PATTERN = r'^version:\s*"([^"]+)"'

# Every entry has to say where it applies, for example "- **Server:** ...". Empty: no such label.
PLACES = ()

GROUPS = ("Added", "Changed", "Fixed", "Security")
UNRELEASED = "Unreleased"
HEADING = re.compile(r"## v(\d+(?:\.\d+)+)(?: to v\d+(?:\.\d+)+)? \((\d{4}-\d{2}-\d{2})\)")


class ChangelogError(Exception):
    pass


def split(text):
    """Returns the text above the first version and a list of (name, heading, body)."""
    parts = re.split(r"^(## .*)$", text, flags=re.MULTILINE)
    sections = []
    for heading, body in zip(parts[1::2], parts[2::2]):
        heading = heading.strip()
        if heading == f"## {UNRELEASED}":
            name = UNRELEASED
        elif match := HEADING.fullmatch(heading):
            name = match.group(1)
        else:
            raise ChangelogError(f'"{heading}" should look like "## v1.2.3 (2027-01-31)" or "## {UNRELEASED}".')
        sections.append((name, heading, body.strip("\n")))
    return parts[0], sections


def as_numbers(version):
    return [int(number) for number in version.split(".")]


def check_body(name, body):
    """Only groups and one-line entries are allowed, and no group may be empty or come twice."""
    groups = []
    entries = 0
    for line in filter(str.strip, body.split("\n")):
        if line.startswith("### "):
            group = line[4:].strip()
            if group not in GROUPS:
                raise ChangelogError(f'{name}: "{group}" is not one of {", ".join(GROUPS)}.')
            if group in groups:
                raise ChangelogError(f'{name}: "{group}" is there twice.')
            if groups and not entries:
                raise ChangelogError(f'{name}: "{groups[-1]}" has no entries.')
            groups.append(group)
            entries = 0
        elif line.startswith("- ") and groups:
            entries += 1
            if PLACES:
                label = re.match(r"- \*\*([^*]+):\*\* \S", line)
                if not label or any(place not in PLACES for place in label.group(1).split(", ")):
                    raise ChangelogError(f'{name}: "{line[:70]}" should start with "- **<{" | ".join(PLACES)}>:** ".')
        else:
            raise ChangelogError(f'{name}: "{line[:70]}" is neither a group nor an entry of one.')
    if groups and not entries:
        raise ChangelogError(f'{name}: "{groups[-1]}" has no entries.')
    return bool(groups)


def check(text, current_version):
    _, sections = split(text)
    names = [name for name, _, _ in sections]
    if names[:1] != [UNRELEASED]:
        raise ChangelogError(f'The first part must be "## {UNRELEASED}".')
    versions = names[1:]
    if UNRELEASED in versions:
        raise ChangelogError(f'"## {UNRELEASED}" is there twice.')
    for newer, older in zip(versions, versions[1:]):
        if as_numbers(newer) <= as_numbers(older):
            raise ChangelogError(f"v{older} must not come after v{newer}; the newest version is at the top.")
    for name, _, body in sections:
        if not check_body(name, body) and name != UNRELEASED:
            raise ChangelogError(f"v{name} has no entries.")
    if current_version not in versions:
        raise ChangelogError(f"v{current_version} has no part. Run: python scripts/changelog.py release {current_version}")


def release(text, version, date):
    """Returns the text with everything under "Unreleased" moved to the new version."""
    top, sections = split(text)
    if any(name == version for name, _, _ in sections):
        raise ChangelogError(f"v{version} is already in the changelog.")
    if not sections or sections[0][0] != UNRELEASED or not check_body(UNRELEASED, sections[0][2]):
        raise ChangelogError(f'Nothing under "## {UNRELEASED}". Write down what is new before the release.')
    sections[:1] = [(UNRELEASED, f"## {UNRELEASED}", ""), (version, f"## v{version} ({date})", sections[0][2])]
    parts = [top.strip("\n")]
    for _, heading, body in sections:
        parts += [heading, body] if body else [heading]
    return "\n\n".join(parts) + "\n"


def show(text, version):
    for name, _, body in split(text)[1]:
        if name == version and check_body(name, body):
            return body
    raise ChangelogError(f"v{version} has no entries in CHANGELOG.md. Run: python scripts/changelog.py release {version}")


def current_version():
    match = re.search(VERSION_PATTERN, VERSION_FILE.read_text(encoding="utf-8"), re.MULTILINE)
    if not match:
        raise ChangelogError(f"No version found in {VERSION_FILE.name}.")
    return match.group(1)


def main(args):
    sys.stdout.reconfigure(encoding="utf-8")
    # Reading turns CRLF into LF; the file keeps the line endings it has.
    newline = "\r\n" if b"\r\n" in CHANGELOG.read_bytes() else "\n"
    text = CHANGELOG.read_text(encoding="utf-8")
    command, version = (args + ["", ""])[:2]
    version = version.removeprefix("v")
    if command == "check" and len(args) == 1:
        check(text, current_version())
        print("CHANGELOG.md is valid.")
    elif command in ("release", "show") and len(args) == 2 and re.fullmatch(r"\d+(\.\d+)+", version):
        if command == "show":
            print(show(text, version))
        else:
            new_text = release(text, version, datetime.date.today().isoformat())
            CHANGELOG.write_text(new_text, encoding="utf-8", newline=newline)
            print(f"CHANGELOG.md: everything under {UNRELEASED} is now v{version}.")
    else:
        raise ChangelogError(__doc__)


if __name__ == "__main__":
    try:
        main(sys.argv[1:])
    except ChangelogError as error:
        sys.exit(str(error))

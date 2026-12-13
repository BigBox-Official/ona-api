# ona-emails source

How `../ona-emails.html` is made: `kit.py` (email-safe building blocks: tables, inline styles, dark-mode classes), `emails.py` (every email's copy, sample data and plain-text version), `build.py` (writes the reference page). Run `python3 build.py` here to rebuild it.

This is a design reference, not production code. Port each email to `src/shared/email/templates/*.hbs` (shared pieces as partials in `templates/partials/`), keeping the markup, inline styles, class names (they drive dark mode) and copy. See `docs/DESIGN-SYNC.md` §24.

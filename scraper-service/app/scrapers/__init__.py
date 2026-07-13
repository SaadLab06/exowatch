"""Built-in scrapers. Importing a module here self-registers it via @register.

To add a source: copy `_template.py`, give it a unique key, implement `scrape`, and
import it below. Then point a `sources` row at it (intake_method='scrape',
scraper_key='your_key')."""

from . import _template  # noqa: F401  registers "_template"
from . import example_newsroom  # noqa: F401  registers "example_newsroom"

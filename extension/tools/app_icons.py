"""Copies CometOTP's icons from a checkout of the Android app into static/icons/, as SVG.

The extension looks like the app, so it draws the app's own icons rather than copies made by hand:

- services/<name>.svg: every service icon, named as the app names it (EntryThumbnail.kt), which is
  the name the phone sends in a service's `icon` (docs/protocol.md). Run this again when the app
  gains icons; a name the extension does not have falls back to the service's letter tile.
- ui/<name>.svg: the icons and illustrations of the extension's pages (UI below), which the pages
  use as masks, so each takes the colour of the theme.
- logo.svg: the horizontal logo, the mark beside the name. Its mark is taken from ic_logo_mark,
  which is the same shape drawn with curves, so it stays smooth at any size.

Android's vector drawables are nearly SVG: this renames their attributes and turns groups, clip
paths and gradients into SVG's. It stops at anything it does not know, rather than draw it wrong.
Needs Python 3 only:

    python3 -I extension/tools/app_icons.py ../CometOTP
"""
import pathlib
import re
import sys
import xml.etree.ElementTree as ET
from xml.sax.saxutils import quoteattr

ICONS = pathlib.Path(__file__).resolve().parents[1] / 'static' / 'icons'
ANDROID = '{http://schemas.android.com/apk/res/android}'
AAPT_ATTR = '{http://schemas.android.com/aapt}attr'

# The pages' icons, by what they are for here, and the app's drawable for each.
UI = {
    'back': 'ic_arrow_back',
    'check': 'ic_check_mark',
    'chevron-down': 'ic_chevron_down',
    'close': 'ic_close',
    'code': 'ic_dialpad',
    'computer': 'ic_computer',
    'copy': 'ic_copy',
    'empty': 'ill_empty_services',
    'eye': 'ic_visibility_visible',
    'eye-off': 'ic_visibility_invisible',
    'fingerprint': 'ic_fingerprint',
    'info': 'ic_info_outline',
    'lock': 'ic_lock_outline',
    'no-results': 'ill_no_results',
    'search': 'ic_search',
    'settings': 'ic_settings_gear',
    'update': 'ic_history_gray',
    'warning': 'ic_warning_triangle',
}

# Paths the app has wrong, and what they should be. Vercel's lost the space that makes its second
# pair of numbers a line, so its triangle is not drawn at all.
CORRECTED = {'m12 1.608m12 20.784H0Z': 'm12 1.608 12 20.784H0Z'}

# Drawables' attributes that SVG has under another name.
PLAIN = {'fillType': 'fill-rule', 'strokeWidth': 'stroke-width', 'strokeLineCap': 'stroke-linecap', 'strokeLineJoin': 'stroke-linejoin'}
KNOWN = {'name', 'pathData', 'fillColor', 'strokeColor', 'fillAlpha', 'strokeAlpha', *PLAIN}


def number(value):
    return f'{float(value):.4f}'.rstrip('0').rstrip('.')


def colour(value):
    """An Android colour, #RGB, #ARGB, #RRGGBB or #AARRGGBB, as SVG's colour and its opacity."""
    if value in ('@android:color/white', '@color/white'):
        return '#fff', 1.0
    if value == '@android:color/transparent':
        return 'none', 1.0
    if not re.fullmatch(r'#(?:[0-9A-Fa-f]{3,4}|[0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})', value):
        raise ValueError(f'unknown colour {value}')
    digits = value[1:].lower()
    if len(digits) < 5:
        digits = ''.join(c * 2 for c in digits)
    alpha = int(digits[:-6], 16) / 255 if len(digits) == 8 else 1.0
    return f'#{digits[-6:]}', alpha


class Drawable:
    """One vector drawable, turned into SVG."""

    def __init__(self, path):
        self.root = ET.parse(path).getroot()
        self.defs = []

    def paint(self, element, which):
        """The fill or stroke of a path: SVG's paint and its opacity."""
        flat = element.get(f'{ANDROID}{which}Color')
        if flat is not None:
            return colour(flat)
        for child in element:
            if child.tag == AAPT_ATTR and child.get('name') == f'android:{which}Color':
                return self.gradient(child.find('gradient')), 1.0
        return 'none', 1.0

    def gradient(self, element):
        get = lambda name: element.get(f'{ANDROID}{name}')
        kind = get('type') or 'linear'
        name = f'g{len(self.defs)}'
        if kind == 'linear':
            tag = 'linearGradient'
            where = {'x1': get('startX'), 'y1': get('startY'), 'x2': get('endX'), 'y2': get('endY')}
        elif kind == 'radial':
            tag = 'radialGradient'
            where = {'cx': get('centerX'), 'cy': get('centerY'), 'r': get('gradientRadius')}
        else:
            raise ValueError(f'unknown gradient {kind}')
        stops = []
        for item in element.findall('item'):
            stop, alpha = colour(item.get(f'{ANDROID}color'))
            opacity = f' stop-opacity="{number(alpha)}"' if alpha < 1 else ''
            stops.append(f'<stop offset="{number(item.get(f"{ANDROID}offset"))}" stop-color="{stop}"{opacity}/>')
        place = ''.join(f' {key}="{number(value)}"' for key, value in where.items())
        self.defs.append(f'<{tag} id="{name}" gradientUnits="userSpaceOnUse"{place}>{"".join(stops)}</{tag}>')
        return f'url(#{name})'

    def draw_path(self, element):
        attributes = {name.removeprefix(ANDROID): value for name, value in element.attrib.items()}
        for name in attributes:
            if name not in KNOWN and not name.startswith('{'):
                raise ValueError(f'unknown path attribute {name}')
        data = re.sub(r'\s+', ' ', attributes['pathData'].strip())
        out = [f'd={quoteattr(CORRECTED.get(data, data))}']
        fill, alpha = self.paint(element, 'fill')
        alpha *= float(attributes.get('fillAlpha', 1))
        out.append(f'fill="{fill}"')
        if alpha < 1 and fill != 'none':
            out.append(f'fill-opacity="{number(alpha)}"')
        stroke, alpha = self.paint(element, 'stroke')
        # Android's strokes are 0 wide unless given a width, where SVG's are 1.
        stroked = stroke != 'none' and float(attributes.get('strokeWidth', 0)) > 0
        if stroked:
            alpha *= float(attributes.get('strokeAlpha', 1))
            out.append(f'stroke="{stroke}"')
            if alpha < 1:
                out.append(f'stroke-opacity="{number(alpha)}"')
        for name, svg in PLAIN.items():
            if name in attributes and (stroked or name == 'fillType'):
                out.append(f'{svg}="{attributes[name].lower()}"')
        return f'<path {" ".join(out)}/>'

    def draw(self, parent):
        """What `parent` holds. A clip path clips what comes after it in its group."""
        out, closing = [], ''
        for element in parent:
            if element.tag == 'path':
                out.append(self.draw_path(element))
            elif element.tag == 'group':
                out.append(self.draw_group(element))
            elif element.tag == 'clip-path':
                name = f'c{len(self.defs)}'
                self.defs.append(f'<clipPath id="{name}"><path d={quoteattr(element.get(f"{ANDROID}pathData").strip())}/></clipPath>')
                out.append(f'<g clip-path="url(#{name})">')
                closing += '</g>'
            else:
                raise ValueError(f'unknown element {element.tag}')
        return ''.join(out) + closing

    def draw_group(self, element):
        values = {name.removeprefix(ANDROID): value for name, value in element.attrib.items()}
        if set(values) - {'name', 'translateX', 'translateY', 'scaleX', 'scaleY'}:
            raise ValueError(f'unknown group attributes {sorted(values)}')
        transform = []
        if 'translateX' in values or 'translateY' in values:
            transform.append(f'translate({number(values.get("translateX", 0))} {number(values.get("translateY", 0))})')
        if 'scaleX' in values or 'scaleY' in values:
            transform.append(f'scale({number(values.get("scaleX", 1))} {number(values.get("scaleY", 1))})')
        inner = self.draw(element)
        return f'<g transform="{" ".join(transform)}">{inner}</g>' if transform else f'<g>{inner}</g>'

    def svg(self):
        size = {side: float(re.match(r'[\d.]+', self.root.get(f'{ANDROID}{side}')).group()) for side in ('width', 'height')}
        box = [float(self.root.get(f'{ANDROID}viewport{side}')) for side in ('Width', 'Height')]
        body = self.draw(self.root)
        defs = f'<defs>{"".join(self.defs)}</defs>' if self.defs else ''
        # Android stretches the drawing to the drawable's size.
        stretch = abs(size['width'] / size['height'] - box[0] / box[1]) > 0.01
        aspect = ' preserveAspectRatio="none"' if stretch else ''
        return (
            f'<svg xmlns="http://www.w3.org/2000/svg" width="{number(size["width"])}" height="{number(size["height"])}" '
            f'viewBox="0 0 {number(box[0])} {number(box[1])}"{aspect}>{defs}{body}</svg>\n'
        )


def path_data(path):
    return ET.parse(path).getroot().find('path').get(f'{ANDROID}pathData')


def logo(drawables):
    """The horizontal logo: its first subpath is the mark, drawn in straight lines; the rest is the name."""
    subpaths = re.findall(r'M[^M]+', path_data(drawables / 'ic_logo_horizontal.xml'))
    mark = path_data(drawables / 'ic_logo_mark.xml')
    # The mark is 23.5 of the logo's 100 wide, from its left edge.
    return (
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 15.9">'
        f'<path fill-rule="evenodd" transform="scale(.235)" d="{mark}"/>'
        f'<path fill-rule="evenodd" d="{"".join(subpaths[1:]).strip()}"/></svg>\n'
    )


def write(path, svg):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(svg, encoding='utf-8', newline='\n')


def main(app):
    source = pathlib.Path(app).expanduser() / 'app' / 'src' / 'main'
    drawables = source / 'res' / 'drawable'
    kotlin = next((source / 'java').rglob('EntryThumbnail.kt')).read_text(encoding='utf-8')
    names = dict(re.findall(r'^\s+(\w+)\(R\.drawable\.(\w+)\)', kotlin, re.M))
    if len({name.lower() for name in names}) != len(names):
        raise ValueError('two icons whose names differ only in case, which some file systems cannot keep apart')

    for folder in ('services', 'ui'):
        for old in (ICONS / folder).glob('*.svg'):
            old.unlink()
    for folder, icons in (('services', names), ('ui', UI)):
        for name, drawable in sorted(icons.items()):
            try:
                write(ICONS / folder / f'{name}.svg', Drawable(drawables / f'{drawable}.xml').svg())
            except (ValueError, KeyError, AttributeError) as error:
                raise SystemExit(f'{drawable}: {error}') from error
        print(f'{folder}: {len(icons)} icons')
    write(ICONS / 'logo.svg', logo(drawables))


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    main(sys.argv[1])

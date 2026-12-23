# Dev only: the pictures of each gift side by side, one row a gift.
import sys
from PIL import Image, ImageDraw, ImageFont
out, tag, views, ids = sys.argv[1], sys.argv[2], sys.argv[3].split(','), sys.argv[4:]
S = 520 if len(views) > 1 else 400
f = ImageFont.truetype('arial.ttf', 18)
rows = []
if len(views) == 1:
    cols = min(5, len(ids)); im = Image.new('RGB', (cols * S, ((len(ids) + cols - 1) // cols) * S), 'white')
    for i, g in enumerate(ids):
        im.paste(Image.open(f'{out}/{g}{tag}.{views[0]}.png').convert('RGB').resize((S, S), Image.LANCZOS), ((i % cols) * S, (i // cols) * S)); ImageDraw.Draw(im).text(((i % cols) * S + 8, (i // cols) * S + 6), g, fill='#444', font=f)
else:
    im = Image.new('RGB', (len(views) * S, len(ids) * S), 'white')
    for j, g in enumerate(ids):
        for i, v in enumerate(views):
            im.paste(Image.open(f'{out}/{g}{tag}.{v}.png').convert('RGB').resize((S, S), Image.LANCZOS), (i * S, j * S)); ImageDraw.Draw(im).text((i * S + 8, j * S + 6), f'{g} {v}', fill='#444', font=f)
name = f'{out}/{ids[0] if len(ids) == 1 else "sheet"}{tag}.jpg'
im.save(name, quality=88); print(name)

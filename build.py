# src의 모듈을 합쳐 더블클릭으로 실행되는 play.html을 만든다: python3 build.py
import pathlib, re
ORDER = ['config', 'skills', 'textures', 'mapData', 'merge', 'map', 'physics', 'items', 'wardrobe', 'entities', 'ice', 'portrait', 'qr', 'audio', 'combat', 'gimmicks', 'aim', 'bot', 'pickups', 'net', 'touch', 'minimap', 'score', 'results', 'panels', 'lobby', 'main']   # 새 모듈은 의존 순서대로 추가
code = "import * as THREE from 'three';\n"
for name in ORDER:
    src = pathlib.Path(f'src/{name}.js').read_text(encoding='utf-8')
    src = re.sub(r'^import .*?;\n', '', src, flags=re.M)
    code += re.sub(r'^export ', '', src, flags=re.M)
html = pathlib.Path('index.html').read_text(encoding='utf-8')
html = html.replace('<script type="module" src="./src/main.js"></script>',
                    '<script type="module">\n' + code + '</script>')
pathlib.Path('play.html').write_text(html, encoding='utf-8')

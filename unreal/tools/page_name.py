# Puts the game's name on the loading page of a browser package: python page_name.py <package folder> <A or B>. File names keep the project's name.
import re, sys
NAMES = {'A': 'Grand Traffic Auto: Bengaluru', 'B': 'Grand Traffic Auto: Bengaluru South and East'}
STYLE = '<style id="name-style">#art h1{font-size:min(8.5cqh,5.6cqw);line-height:1.1;text-wrap:balance}</style>'          # long names: smaller letters, two even lines at most


def name_page(html, name):
    for pattern in (r'(<title>)[^<]*(</title>)', r'(<h1 id="cover-title">)[^<]*(</h1>)', r'(<meta name="apple-mobile-web-app-title" content=")[^"]*(">)', r'(<canvas id="canvas"[^>]*aria-label=")[^"]*(")'):
        html, count = re.subn(pattern, lambda m: m[1] + name + m[2], html)
        assert count == 1, pattern
    return html if STYLE in html else html.replace('</head>', STYLE + '\n</head>', 1)


if __name__ == '__main__':
    page = sys.argv[1] + '/index.html'; text = open(page, encoding='utf8', newline='').read()
    open(page, 'w', encoding='utf8', newline='').write(name_page(text, NAMES[sys.argv[2]])); print('page says', NAMES[sys.argv[2]])

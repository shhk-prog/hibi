# Notion 風の zip を作る（Zip64 強制・ID なしの新しい形式・中に zip）
import zipfile, io, sys
out = sys.argv[1]
inner = io.BytesIO()
with zipfile.ZipFile(inner, 'w', zipfile.ZIP_DEFLATED) as z:
    base = 'Private & Shared/日記/Diary DB テンプレ/'
    z.writestr(base + '海に行った.md', '# 海に行った\n\n日付: July 5, 2026\nタグ: 旅行\n\n<aside>\n**今日できたこと**\n\n- 泳いだ\n</aside>\n\n# 日記\n\n楽しかった\n\n![1000002934.jpg](%E6%B5%B7%E3%81%AB%E8%A1%8C%E3%81%A3%E3%81%9F/1000002934.jpg)\n')
    z.writestr(base + '海に行った/1000002934.jpg', b'\xff\xd8\xff' + b'0' * 5000)
    g = 'Private & Shared/日記/Galleryテンプレ/'
    z.writestr(g + '2024 12 16.md', '# 2024 12 16\n\n日付: December 16, 2024\n\n![1.jpg](2024%2012%2016/1.jpg)\n')
    z.writestr(g + '2024 12 16/1.jpg', b'\xff\xd8\xff' + b'1' * 5000)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    zi = zipfile.ZipInfo('ExportBlock-Part-1.zip')
    with z.open(zi, 'w', force_zip64=True) as f:
        f.write(inner.getvalue())

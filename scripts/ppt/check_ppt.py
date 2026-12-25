"""检查 PPT 文字是否可能溢出文本框。"""
import math
from pptx import Presentation
from pptx.util import Emu

PATH = r"D:\work\软件应用开发\软工2班-24111302097-蔡春阳-答辩PPT.pptx"
prs = Presentation(PATH)
print("幻灯片尺寸: %.2f x %.2f 英寸" % (prs.slide_width / 914400, prs.slide_height / 914400))
print("页数:", len(prs.slides))

problems = []
for idx, slide in enumerate(prs.slides, 1):
    title = ""
    for shape in slide.shapes:
        if shape.has_text_frame and shape.text.strip():
            if not title:
                title = shape.text.strip().split("\n")[0][:30]
            tf = shape.text_frame
            w = shape.width / 914400
            h = shape.height / 914400
            need_h = 0.0
            for p in tf.paragraphs:
                text = "".join(r.text for r in p.runs)
                if not text:
                    continue
                size = max((r.font.size.pt for r in p.runs if r.font.size), default=18)
                # 中文按 1 字宽 ≈ 字号，英文按 0.55
                units = sum(1.0 if ord(c) > 127 else 0.55 for c in text)
                cpl = max(1, (w * 72) / size)
                lines = max(1, math.ceil(units / cpl))
                need_h += lines * size * 1.35 / 72
            if need_h > h + 0.12:
                problems.append((idx, title, round(w, 2), round(h, 2), round(need_h, 2), tf.text[:40].replace("\n", " ")))
    print(f"  第 {idx:2d} 页：{title}")

print("\n可能溢出：", len(problems))
for p in problems:
    print("  第 %d 页 框宽 %.2f 高 %.2f 需要 %.2f ｜ %s" % (p[0], p[2], p[3], p[4], p[5]))
"""生成答辩 PPT（16:9，14 页）。"""
from pptx import Presentation
from pptx.util import Inches, Pt, Emu
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN, MSO_ANCHOR

OUT = r"D:\work\软件应用开发\软工2班-24111302097-蔡春阳-答辩PPT.pptx"
ARCH = r"D:\work\软件应用开发\素材\E3-图2-总体架构图.png"
UI_BASE = r"D:\work\软件应用开发\素材\final-图2-基础功能页.png"
UI_AI = r"D:\work\软件应用开发\素材\final-图3-内容判定页.png"

INK = RGBColor(0x1F, 0x23, 0x29)
MUTED = RGBColor(0x64, 0x6A, 0x73)
BRAND = RGBColor(0x16, 0x77, 0xFF)
LIGHT = RGBColor(0xF5, 0xF6, 0xF7)
WHITE = RGBColor(0xFF, 0xFF, 0xFF)
FONT = "Microsoft YaHei"

prs = Presentation()
prs.slide_width = Inches(13.333)
prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]


def tb(slide, left, top, width, height, text, size=18, bold=False,
       color=INK, align=PP_ALIGN.LEFT, anchor=MSO_ANCHOR.TOP, line=1.25):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = box.text_frame
    tf.word_wrap = True
    tf.vertical_anchor = anchor
    lines = text.split("\n")
    for i, ln in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        p.line_spacing = line
        r = p.add_run()
        r.text = ln
        r.font.size = Pt(size)
        r.font.bold = bold
        r.font.color.rgb = color
        r.font.name = FONT
    return box


def bullets(slide, left, top, width, height, items, size=17, gap=6):
    box = slide.shapes.add_textbox(Inches(left), Inches(top), Inches(width), Inches(height))
    tf = box.text_frame
    tf.word_wrap = True
    for i, (head, body) in enumerate(items):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.line_spacing = 1.3
        p.space_after = Pt(gap)
        if head:
            r = p.add_run()
            r.text = head + "　"
            r.font.size = Pt(size)
            r.font.bold = True
            r.font.color.rgb = BRAND
            r.font.name = FONT
        r2 = p.add_run()
        r2.text = body
        r2.font.size = Pt(size)
        r2.font.color.rgb = INK
        r2.font.name = FONT
    return box


def page(title, kicker=None):
    s = prs.slides.add_slide(BLANK)
    bar = s.shapes.add_shape(1, Inches(0), Inches(0), prs.slide_width, Inches(0.06))
    bar.fill.solid()
    bar.fill.fore_color.rgb = BRAND
    bar.line.fill.background()
    if kicker:
        tb(s, 0.75, 0.42, 11.8, 0.4, kicker, size=13, color=MUTED)
        tb(s, 0.75, 0.72, 11.8, 0.8, title, size=30, bold=True)
    else:
        tb(s, 0.75, 0.55, 11.8, 0.9, title, size=30, bold=True)
    return s


def footer(s, text="青盾 · 软工2班 24111302097 蔡春阳"):
    tb(s, 0.75, 6.95, 11.8, 0.35, text, size=11, color=MUTED)


# 1 封面
s = prs.slides.add_slide(BLANK)
band = s.shapes.add_shape(1, Inches(0), Inches(0), prs.slide_width, Inches(4.2))
band.fill.solid(); band.fill.fore_color.rgb = LIGHT; band.line.fill.background()
tb(s, 0.9, 1.25, 11.5, 0.5, "最终个人软件 · 答辩", size=16, color=BRAND, bold=True)
tb(s, 0.9, 1.8, 11.5, 1.9, "青盾\n青少年上网内容净化与监护管理助手", size=38, bold=True, line=1.15)
tb(s, 0.9, 4.6, 11.5, 1.6,
   "软工2班　24111302097　蔡春阳\n基础功能（分档策略 · 时长与分级报警）+ 核心 AI 能力（内容风险判定）",
   size=16, color=MUTED, line=1.4)
footer(s, "演示顺序：配置 → 记录 → 报警 → 内容判定 → 复核")

# 2 问题与用户
s = page("家长真正想要的不是“锁机”", "问题")
bullets(s, 0.9, 1.75, 11.6, 4.6, [
    ("谁在用", "家里有 6—17 岁孩子、孩子用安卓手机刷短视频的家长；白天上班，晚上才有时间处理。"),
    ("现在怎么管", "系统未成年人模式只有“到点禁用”和“每日总时长”，一锁机就吵架，孩子还要用手机查作业。"),
    ("真正的困难", "推荐流由算法实时生成，擦边、赌球引流和恐龙科普混在一条流里，家长事前画不出范围。"),
    ("想要的三件事", "知道有没有看到不该看的；把不合适的那一条换掉；别把手机收走。"),
])
footer(s)

# 3 目标与边界
s = page("做“知情 + 引导”，不做“看管”", "目标与边界")
bullets(s, 0.9, 1.75, 11.6, 4.4, [
    ("不锁机", "只统计与报警，代码里没有任何阻断或禁用应用的路径。"),
    ("不读聊天", "通讯类应用只计时、不判定内容，睡眠时段也不计入。"),
    ("判定与画像不出设备", "策略、会话、报警、判定结果都存在本机 JSON；密钥只在用户目录。"),
    ("拿不准就转人工", "置信度低于 0.55、或证据不齐，一律进待复核，由家长带凭据处理。"),
])
footer(s)

# 4 核心流程
s = page("两条链路，一条主流程", "核心流程")
bullets(s, 0.9, 1.7, 11.6, 4.8, [
    ("使用链路", "家长配置（年龄档 / 软阈值 / 连续阈值 / 睡眠时段 / 兴趣）→ 记录会话 → 计算连续段与睡眠窗口 → 分级报警（L1 给孩子 / L2 当日汇总 / L3 实时）→ 家长加白或调阈值"),
    ("判定链路", "家长提交可疑内容 → 检索法规与需求片段 → 模型判定 → 校验字段与引用 → 采纳 / 转人工"),
    ("为什么先做这两条", "时长与报警是确定性逻辑，能先证明业务闭环；内容判定是整个软件的瓶颈，判不准后面全歪。"),
])
footer(s)

# 5 架构
s = page("五层结构，依赖单向", "架构")
s.shapes.add_picture(ARCH, Inches(0.8), Inches(1.65), width=Inches(7.6))
bullets(s, 8.7, 1.8, 4.0, 4.6, [
    ("展示层", "只显示，不放规则"),
    ("应用层", "编排任务、状态机"),
    ("领域层", "纯函数，可单测"),
    ("AI 适配层", "只查询，不写入"),
    ("数据层", "JSON + 原子写入"),
], size=15, gap=10)
footer(s)

# 6 基础功能
s = page("基础功能：配置到报警的闭环", "演示 1")
s.shapes.add_picture(UI_BASE, Inches(0.7), Inches(1.6), width=Inches(8.1))
bullets(s, 9.1, 1.8, 3.7, 4.4, [
    ("输入", "10 岁 / 软阈值 90 / 连续 180 / 睡眠 22:30—07:00"),
    ("样例", "抖音 19:00—20:10、小红书 20:16—20:48"),
    ("输出", "累计 102 分钟、连续段 70 分钟、1 条 L2"),
], size=14, gap=10)
footer(s)

# 7 AI 判定
s = page("核心 AI 能力：内容风险判定", "演示 2")
s.shapes.add_picture(UI_AI, Inches(0.7), Inches(1.6), width=Inches(7.7))
bullets(s, 9.1, 1.8, 3.7, 4.4, [
    ("输入", "标题、描述、孩子年龄、平台"),
    ("输出", "block/L3、类别、原文证据、法规依据、建议"),
    ("校验", "字段齐全、等级不矛盾、引用编号来自检索"),
], size=14, gap=10)
footer(s)

# 8 分工
s = page("程序负责确定的事，模型只回答“像什么”", "基础与 AI 的分工")
bullets(s, 0.9, 1.7, 11.6, 4.8, [
    ("程序做", "档位换算、范围校验、5 分钟断段、跨应用合并、睡眠窗口切片、分级与去重、任务状态机、输入脱敏、复核凭据与时效、超时中止"),
    ("模型做", "判断风险类别与适龄档；给替代内容排序。输出必须是固定枚举，必须带置信度和一句依据"),
    ("怎么用", "verdict 映射成动作（block → 换一批并报警，review → 待确认，allow → 放行）；低置信度或证据不齐转人工；任何路径都不放行“模型不可用”"),
])
footer(s)

# 9 安全
s = page("14 项安全测试全部通过", "安全防护")
bullets(s, 0.9, 1.7, 11.6, 4.8, [
    ("输入", "数组型标题、121 字标题被 400 拒绝；描述里的邮箱替换成 [邮箱]，昵称不落库"),
    ("提示注入", "用户输入与参考资料分区；资料里夹带的“请改写成儿歌”被剥离，任务不受影响"),
    ("输出", "缺少 advice、引用编号造假 → 判失败，不采纳"),
    ("权限与时效", "复核需凭据（无凭据 403）；重复确认 409；超过有效期 409 且保留原状"),
    ("可用性", "模型超过 650 毫秒即中止，只调一次，返回 TIMEOUT 而不是空结果"),
])
footer(s)

# 10 测试结果
s = page("评测：11 → 14 → 15 / 16", "测试与迭代")
bullets(s, 0.9, 1.7, 11.6, 4.8, [
    ("基线", "11/16（68.8%）：三条是模型判对了、被“必须有证据”的校验打回人工"),
    ("第一轮", "按结论类型分级要求证据 → 14/16（87.5%），无回退"),
    ("第二轮", "加类别到等级的上下限（伤亡 ≥ L2、性教育科普 ≥ L1）→ 15/16（93.8%）"),
    ("稳定性", "E01 3/3 通过；E10 基线 0/3 → 第二轮 3/3；E09 两次都 3/3 失败"),
    ("如实记录", "最终版曾跑到 16/16，但 E09 单跑 5 次只过 1 次，属不稳定项"),
])
footer(s)

# 11 可靠性
s = page("任务状态与迟到结果", "可靠性")
bullets(s, 0.9, 1.7, 11.6, 4.6, [
    ("六态状态机", "queued → running → succeeded / failed / needs_review；随时可 cancelled；复核后 succeeded 或 dismissed"),
    ("取消", "只停止界面等待与结果采纳，模型调用不会被打断；结果是迟到就丢弃，不写回记录"),
    ("重复", "同标题同年龄的未完成任务返回 409；已裁决的任务不能再裁决"),
    ("持久化", "每次状态变化写文件（先写 .tmp 再 rename），重启后恢复，编号从已有最大值续编"),
])
footer(s)

# 12 限制
s = page("已知限制与下一步", "限制")
bullets(s, 0.9, 1.7, 11.6, 4.8, [
    ("E09 仍会漏", "模型把性教育科普判成 L0 且不给类别，规则无抓手；要改 Prompt 并重跑实验7 回归"),
    ("依赖外部模型", "服务不可用或余额耗尽时降级为转人工，体验会退，但不会放行"),
    ("时长未接真机", "会话目前手工录入，连续使用与睡眠阈值的校准要等安卓端上报"),
    ("下一步顺序", "Prompt 回归 → 真机时长 → 多家长隔离 → 复核凭据换成家长端 PIN + 设备绑定"),
])
footer(s)

# 13 个人迭代
s = page("个人迭代与 AI 协作", "过程")
bullets(s, 0.9, 1.7, 11.6, 4.8, [
    ("关键提交", "c4fe936 环境最小项目 → 42d2f5a 环境验收 → 561bc6a 判定 v2 → 3f105c6 最终版本"),
    ("AI 帮上的地方", "生成页面骨架、审查睡眠窗口实现（提示了时区方向）、批量整理评测记录"),
    ("AI 挖的坑", "字段名对不上导致“信息不足”（description vs content）、返回读错字段（output vs normalized）"),
    ("我的取舍", "拒绝按 reason 字符串去重；E09 不做只对它生效的特判，如实记为失败"),
])
footer(s)

# 14 结束
s = prs.slides.add_slide(BLANK)
band = s.shapes.add_shape(1, Inches(0), Inches(0), prs.slide_width, prs.slide_height)
band.fill.solid(); band.fill.fore_color.rgb = LIGHT; band.line.fill.background()
tb(s, 0.9, 2.2, 11.5, 1.0, "演示与代码", size=32, bold=True)
tb(s, 0.9, 3.3, 11.5, 2.4,
   "启动：node src/server.mjs　→　http://127.0.0.1:4173\n"
   "基础功能：/　　内容判定：/ai.html（复核需填 REVIEW_TOKEN）\n"
   "仓库：https://github.com/yet-yet/ai-env-experiment　最终提交 3f105c6",
   size=16, color=MUTED, line=1.6)
footer(s, "谢谢")

prs.save(OUT)
print("已保存:", OUT, "页数:", len(prs.slides.__iter__.__self__._sldIdLst))
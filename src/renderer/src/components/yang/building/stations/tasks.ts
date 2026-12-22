type Task = { title: string; question: string; parts: string[]; result: string }
export const desks: Record<string, Task> = {
  service: {
    title: '前台铃 · 走一遍',
    question: '这次谁来了，遇到了什么事？',
    parts: ['到店', '接待', '交给同事', '回访'],
    result: '按选择的场景角色演练，找出漏接的位置，补可以直接说的话，标清谁接手。'
  },
  production: {
    title: '样件量台',
    question: '样件名称、尺寸和这次要改的地方',
    parts: ['尺寸', '颜色', '材料', '固定方式', '试装'],
    result: '对照留版给出实测清单。把文件里能确认的参数和需要打样的部分分开列。'
  },
  quality: {
    title: '双稿透镜',
    question: '要对到哪一处？',
    parts: ['版号', '漏项', '说法不同', '使用效果'],
    result: '对照指定版本，列出有分歧的原句、位置、影响和建议改法。引用能核验到的内容。'
  },
  drawing: {
    title: '制图室 · 开画',
    question: '想画什么？有参考图可以带去群里。',
    parts: ['新画一张', '只改局部', '换配色', '保留人物', '对比两版'],
    result: '调用可用绘图能力，保留原图，交回可打开的成品和改动说明。'
  },
  common: {
    title: '给同事留句话',
    question: '这件事要做成什么样？',
    parts: ['找旧稿', '一起做', '复核', '留版'],
    result: ''
  }
}

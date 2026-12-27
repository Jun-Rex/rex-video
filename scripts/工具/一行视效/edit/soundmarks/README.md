# 原声起音提示

从 [Cutscene](https://github.com/BryceOB13/cutscene/blob/f1b011dd253f25dcd2048ab1198321e6c3de7fa5/src/cutscene/core/beats.py) 引入 32 频带谱通量，保留 MIT 许可。本地对短片、静音返回空结果，改为仅检测突出起音。门限为相对包络幅度 3.6，最短间隔 0.24 秒，最多 10 个候选。送给导演时只给最强的一到三个源片时刻，不移动切点、不判定台词或节拍。撞击、风噪和剪接也可能产生起音。

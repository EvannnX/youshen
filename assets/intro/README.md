# 开场地球镜头的数据

均为公有领域，可商用和再分发。

- `earth-night.jpg`：NASA Black Marble 2016 夜间灯光，3600×1800。
  来源：https://earthobservatory.nasa.gov/features/NightLights
- `china-night.jpg`、`fujian-night.jpg`：同一数据集的更高分辨率版本，取自 NASA GIBS（图层 VIIRS_Black_Marble）。
  - 中国：72–136°E、14–54°N，4096×2560（约 1.7 公里/像素）
  - 福建及周边：112.5–125.5°E、20.5–31.5°N，4096×3466（约 350 米/像素，接近数据原始精度 500 米）
  - 镜头逐级下降时依次叠加，避免从模糊突然变清晰。
- `geo.json`：Natural Earth 海岸线与河流（https://www.naturalearthdata.com）。
  - `world`：1:50m 全球海岸线，抽稀到约 0.12°
  - `coast`：1:10m 海岸线，裁剪到福建与台湾海峡（116.5–122.5°E，23–28.5°N）
  - `rivers`：同一范围内的 1:10m 河流中心线（闽江、九龙江、瓯江）
  - 每条线是一维数组 `[经度, 纬度, 经度, 纬度, …]`

由 temple-intro.js 读取。

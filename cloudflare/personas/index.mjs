// Every deity who can be asked on the deity-chat page, by id. The page's own list of figures
// (src/chat/deities.js) uses the same ids.
import baozhangGong from './baozhang-gong.mjs';
import mafu from './mafu.mjs';
import zhaoShizi from './zhao-shizi.mjs';
import zhangDaShizi from './zhang-da-shizi.mjs';
import zhangErShizi from './zhang-er-shizi.mjs';
import huaguangDaShizi from './huaguang-da-shizi.mjs';
import jinlongTaizi from './jinlong-taizi.mjs';
import zhangJunzhu from './zhang-junzhu.mjs';
import haierDi from './haier-di.mjs';
import nezha from './nezha.mjs';
import xiaoTaizi from './xiao-taizi.mjs';
import wenZhuangyuan from './wen-zhuangyuan.mjs';
import qiYe from './qi-ye.mjs';
import baYe from './ba-ye.mjs';
import maYuanshuai from './ma-yuanshuai.mjs';
import wenYuanshuai from './wen-yuanshuai.mjs';
import kangYuanshuai from './kang-yuanshuai.mjs';
import guandi from './guandi.mjs';
import baimaZunwang from './baima-zunwang.mjs';
import fuzhouChenghuang from './fuzhou-chenghuang.mjs';
import wufuDadi from './wufu-dadi.mjs';

export const personas = Object.fromEntries([baozhangGong, mafu, zhaoShizi, zhangDaShizi, zhangErShizi, huaguangDaShizi, jinlongTaizi, zhangJunzhu, haierDi, nezha, xiaoTaizi, wenZhuangyuan, qiYe, baYe, maYuanshuai, wenYuanshuai, kangYuanshuai, guandi, baimaZunwang, fuzhouChenghuang, wufuDadi].map((persona) => [persona.id, persona]));

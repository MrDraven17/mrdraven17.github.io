# 人物、服装、相机与动作来源

## VRoid 人物

人物采用 pixiv 的 VRoid Studio β 版 `HairSample_Male`。原文件的 VRM 元数据将使用人设为 Everyone，将商业用途设为 Allow，将授权设为 CC0。pixiv 官方也将此旧版男性发型样例列入 CC0 清单。[官方样例说明](https://vroid.pixiv.help/hc/en-us/articles/4402614652569-Do-VRoid-Studio-s-sample-models-come-with-conditions-of-use) [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

源文件通过公开归档取得。原文件 SHA-256 为 `7aeca142dabbc26ba0f5b9c998c8f3cb6df341287d67788427ac837223785a3f`。[VRoid 样例归档](https://github.com/madjin/vrm-samples/blob/master/vroid/beta/HairSample_Male.vrm)

本版人物是依据《汪鼎翊的摄影日记》第 33、35、76 页定制的风格化形象。把原版白色上装改为穿旧的蓝色牛仔布，重画黄色帽领、双胸袋、门襟、扣子、车线和裤鞋配色，调整黑发、瞳色与肤色。v04 重新从完整源文件保留发片原始位置、原始发际、头顶发束，以及头部及后颈所需的表面。合并同材质的绘制批次，保留原 VRM Humanoid 骨架、皮肤与服装权重以及全部 14 个具名表情组。人物离线资源为 `character/draven.vrm`。

v05 在本地调整原始 VRoid 脸部网格，增加脸颊和下颌的宽度，修圆下巴并收敛眼裂和眉眼距离。眼睑、嘴唇和表情形变按同一曲面调整。脸型以约 25 岁为造型目标，仍保留原作的风格化画法。

v05 和 v06 的两只八孔马丁靴是为本项目新建的网格，包含皮革鞋面与靴筒、鞋舌、金属鞋眼、交叉鞋带、后拉环、沿条车线和分块橡胶靴底。足骨和胫骨共同驱动靴筒，裤脚伸入靴口。盘坐时的牛仔下摆有独立的坐姿形变以贴合髋部。鞋底接触点由真实鞋底块和围边的局部顶点计算，离线数据在 `character/sole-profile.js`。

## 相机

相机实体网格来自 Innerscene 的 Prism Frame – DSLR Camera。原模型页及 GLB 内嵌声明均采用 CC0 1.0。原文件 SHA-256 为 `d708ea1e0facad83ecaca86b5ae9cb388f77508a7075e52ed5142e28e0a750d2`。[作者模型页](https://www.innerscene.com/tools/library/3d-parts/prism-frame-dslr-camera-8e3035ed) [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/)

保留机身、握柄、光学棱镜、镜头筒、挂耳和控制旋钮的原始网格，重配黑色表面、镜片光泽与金属包边。镜头光点、连接两端挂耳的黑灰肩带及其灰粉色拼段、地面与悬垂两种带形及其摆动在本站实现。相机离线资源为 `character/camera.glb`。

## 步行、跑步与摄影动作

步行动作取自卡内基梅隆大学 Motion Capture Database 的受试者 02、片段 01，跑步取自同一受试者的片段 03。两段动作在本站分别解算、裁取完整跨步，再映射到 VRoid 的实际腿长和手臂长度。转身、盘坐、拾机、抱持与举到右眼的动作由本站控制器制作。[CMU 受试者 02 的动作清单](https://mocap.cs.cmu.edu/search.php?subjectnumber=2) [CMU 使用说明](https://mocap.cs.cmu.edu/faqs.php)

CMU 允许复制、修改和再分发，可在商业产品中使用。单独转售动作数据（包括转换格式后的数据）受限。维护方希望使用者注明数据来源。本站随离线页面提供两组派生步态曲线。[CMU 数据库授权与致谢](https://mocap.cs.cmu.edu/)

> The data used in this project was obtained from mocap.cs.cmu.edu. The database was created with funding from NSF EIA-0196217.

`character/gaits.js` 将每个跨步存成 33 个相位样点。步行周期约 1.092 秒、跨步 1.294 米，跑步周期约 0.750 秒、跨步 1.899 米。14 个通道依次为右踝相对骨盆的横向位置、右踝高度、右踝相对骨盆的前向位置、鞋的俯仰角、对侧腕部相对骨盆的 XYZ、对侧肘部相对骨盆的 XYZ、骨盆横向位移、高度变化、水平转角和胸椎前倾角。长度单位为米，角度单位为弧度。场景的速度和行进距离决定步态混合及播放相位。

`actor.js` 使用 VRoid 的双腿、脊椎、双臂、头和十指骨骼。落地高度取自鞋底从后跟到鞋尖的支撑截面。人物用两手从地面提起相机。停步时双臂放下，右手提机。慢跑时左手托住镜头、右手抓握机身。取景时将橡胶目镜举至右眼。举机和取景时，手腕、指节和光轴跟随同一个相机变换。

## v06 造型与动作参考

盘坐时观察了穿着长裤和鞋坐在地上的正面和侧面照片。人物骨盆落向地面，两侧膝高略有差别，靠前的靴子置于对侧小腿之前。靴筒随小腿共同旋转。起身曲线保存在 `character/rise.js`，按松开交叠的腿、前脚承重、后膝收至髋下、伸髋站稳的顺序编排。动作顺序也参考了 NeuroGen 教材《Neurorehabilitation》第二版印刷页 357 的图 22。[Khoa Le 盘坐照片](https://www.pexels.com/photo/casual-portrait-of-a-smiling-man-outdoors-34544763/) [Dagerotip 侧面盘坐照片](https://www.pexels.com/photo/man-sitting-cross-legged-on-the-floor-and-working-on-his-laptop-15777858/) [NeuroGen 动作图版](https://www.neurogen.in/assets/frontend/pdf/books/NeuroRehabilitation_2nd_Edition.pdf#page=359)

停步时右手抓握柄，肘部自然伸展，相机垂在右侧大腿外，镜头朝下。肩带从两个挂耳沿重力方向垂落。取景时右手握住机身，左手托住镜头。[Mong Mong 的垂手提机照片](https://www.pexels.com/photo/photo-of-person-holding-black-camera-4370143/) [Connor Scott McManus 的握柄特写](https://www.pexels.com/photo/close-up-of-man-holding-professional-camera-11795441/) [尼康的双手持机图示](https://www.nikonusa.com/learn-and-explore/c/tips-and-techniques/getting-started-how-to-hold-your-dslr-camera)

八孔系带靴采用新建的油蜡皮鞋面、后帮拼皮、鞋头屈折纹与沟槽沿条。摄影造型以经典黑色真皮靴实物为参考。脸、耳和手共用调整后的暖肤色，脸颊与唇部保留少量局部血色。蓝衣前片增加左右独立的跟腿骨与坐姿形变，配合收窄的髋部裤型。上述照片与图版仅供观察，网站使用本地制作的几何、贴图和骨骼动作。[Dr. Martens 黑色八孔油皮靴实物](https://www.drmartens.com/us/en/1460-greasy-leather-lace-up-boots-black/p/11822003)

## v07 摄影日记人物与骨骼动作

脸型比例、额发轮廓按摄影日记第 44 页的正面肖像与第 108 页的侧面人物重做。牛仔外套的肩线、袖量和蓝布洗色主要来自第 33 页，黄色帽领沿用作者选定的造型。第 76 页坐姿照片里的棕色鞋履作为本版鞋型与颜色依据。本地生成了鞋楦、鞋面、侧帮、垫圈鞋领、交叉鞋带、鞋眼、上方两对金属鞋钩与沟槽橡胶底。

人物以实际 VRoid Studio 导出的 CC0 HairSample_Male 为基础，网格编辑、贴图修订和骨骼绑定在导出的 VRM 上完成。原版可编辑素材另有免费 BOOTH 归档，下载入口要求登录。本次项目交付的是修改后的 VRM 和网页用动作数据。[原示例介绍](https://hub.vroid.com/en/characters/3783057597263341953/models/5107921928841524641) [原示例可编辑文件](https://booth.pm/en/items/3412505) [VRoid 官方的格式说明](https://vroid.pixiv.help/hc/en-us/articles/23731198070809-About-file-formats-used-by-VRoid-Studio)

离线文件 `character/humanoid-motion.js` 保存两个完整的本地骨骼旋转片段。走路取自 CMU 02_01 第 200 至 331 帧，跑步取自 CMU 02_03 第 4 至 94 帧，原始采样频率 120 Hz。每个片段重采样为 65 个相位，保存 20 根 Humanoid 骨骼的局部四元数。左右腿与手臂各自由原始动捕的同侧骨骼重定向，脊柱、颈部和头部也有各自的轨道。[CMU 原始动作与受试者](https://mocap.cs.cmu.edu/search.php?subjectnumber=2)

页面加载后，`character/bind-motion.js` 用模型的 VRM Humanoid 映射，将同名轨道绑定到实际骨骼，创建两个 Three.js AnimationClip。人物走过的距离决定相位，速度决定走和跑的混合。足底约束按鞋底几何固定受力的鞋跟或鞋尖。地面标记、摆脚轨迹和膝盖弯曲平面共同控制最后的落脚点。持机时使用同一个机身变换约束右手握柄、左手托镜及右眼目镜。

在本地首页按方向键起身。持续按住 W 或上方向键 0.8 秒进入跑步，触屏可向前推住摇杆，松手后观察减速收步与右手自然提机。左右侧面连续回放和实拍对照位于本版本的审阅目录。

## v08 偏分发型、鼻梁与身形

额发和耳后轮廓参照摄影日记第 44、108 页，并按本次造型要求改为四六分。发束从偏向一侧的发缝向两边分开，沿颞部和后脑延伸至帽领。后枕与颈部发线之间有一层连续的发面。新发网格直接绑定到原有头骨。

鼻梁中央略向前延伸，过渡到鼻尖与两侧鼻翼。下颌与颈部的网格边界重新接合。头部整体缩小，眼睛、额发和脸部表情随同一骨架运动。外套肩袖与胸腹的布量也略微收窄。站姿按靴底至发顶与下巴至发顶的长度计算，由 v07 的 6.68 头身调为 v08 的 7.00 头身。[日记与模型对照](../../2026-11-26_雾里见字_人物步态与暹罗猫重塑_v08/审阅/2026-11-26_雾里见字_四六分后颈发与头身比对照_v08.jpg)

## v08 手部与相机

在模型上按真实快门与握柄尺寸重新标定两只手的指节。右手从侧上方接近握柄，左手在相机离开地面后从镜头下方接住。步行时空手在衣侧摆动，收紧了牛仔外套从前臂到袖口的衣量。相机从胯侧到胸前、再到眼前使用弧线，右手可达范围限制相机的位置，袖口在接触机身处产生局部布料位移。

## v09 承重、转向与手部

人体步态参考了 Blender Rigify 的双节腿 IK、膝盖弯曲平面、脚跟与脚掌滚动的控制方式，并沿用原 VRM 骨架和 CMU 的走跑节奏。原始绑定与 Three.js 在线演算属于各自的实现。[Rigify 腿部实现](https://github.com/blender/blender-addons/blob/main/rigify/rigs/limbs/leg.py) [Rigify 手册](https://docs.blender.org/manual/en/5.3/addons/rigging/rigify/rig_types/limbs.html)

右手提相机，左臂随对侧腿摆动。锁骨、胸椎和骨盆分别旋转，左肘在后摆时保持微屈。改变航向时先减速，承重脚围绕靴底支点转向，摆动脚再踏入新的方向。左手接住镜头前会绕开镜圈，两侧袖口各自根据前臂和相机的位置修正。[Collins、Adamczyk 与 Kuo 的人类摆臂实验](https://pubmed.ncbi.nlm.nih.gov/19640879/)

Claudiane Fukuchi、Reginaldo Fukuchi、Marcos Duarte 的公开数据《A public data set of overground and treadmill walking kinematics and kinetics of healthy individuals》以 CC BY 4.0 发布。本版参考了前四名受试者舒适速度地面步行的右膝曲线，按落地时刻对齐并调整为适合模型腿长、足底和场地的屈伸目标。测试曲线和网站动作包含上述处理。[原始数据](https://doi.org/10.6084/m9.figshare.5722711) [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)

## v10 独立步行与起身

步行重定向自 Carnegie Mellon University Graphics Lab 的第 07 号演员第 06 次地面行走。使用 120 Hz 采集序列中连续的两个完整步幅，保留左右臂、腿、骨盆和躯干的独立相位。长靴绕鞋跟与前掌滚动，空出的左手沿真人手腕轨迹摆动。两步之间的骨盆位移、头肩和手肘来自同一次表演。场景按模型骨长和靴底几何调整脚掌落地与承重屈膝。[CMU 动捕数据库，第 07 号演员](https://mocap.cs.cmu.edu/search.php?subjectnumber=7) [07_06 动作数据](https://mocap.cs.cmu.edu/subjects/07/07_06.amc)

盘坐拾机起身按模型与相机的位置单独编排。先解开右脚让靴底承重，再把左脚从身下收至后方，经半跪推地起立。后膝控制点使用模型原骨长和地面高度，约束下沉及折返。真实动作研究中的侧坐起身提供了阶段参考。[从地面起身的动作研究](https://doi.org/10.3390/ijerph20043507)

v10 的脸来自本机 VRoid Studio 2.17.0 新建的「男性」基础角色。人物保留项目身体和黑发。早期样例的说明记录其原始素材，当前组合文件的导出信息见[官方基础脸来源与校验](../../2026-11-28_雾里见字_独立动作序列与少年脸重建_v10/动作序列/2026-11-28_雾里见字_官方男性基础脸来源与校验_v10.md)。

## v13 的服装与靴子

（v13 曾用 CMU 第 140 号演员的采集做起身，v14 已撤下，文件不再随站点分发。）

牛仔外套、铜色车线与纽扣在载入时由本站脚本按原 VRoid 上衣的 UV 版型重新绘制，帆布高帮靴的鞋面、白色橡胶围条、鞋头、鞋带和脚踝内侧圆标按原靴子网格的静止坐标着色，实现见 `character/wardrobe.js`。圆标是不含任何品牌标识的素色圆环。模型文件 `character/draven.vrm` 本身未改动。

## v14 的起身与比例

起身回到盘坐、半跪、站立三个姿势：盘坐与半跪取自本站原有的解算姿势，站姿取自行走控制器。三个姿势之间由各关节直接转动过渡，右腿按大腿与小腿各自的方向弧线转到跪姿，腿部不再做逆解；身体高度按靴底、膝和坐骨中最低的一处贴地。没有使用新的外部动作数据。

头部缩到原大小的 93%，鞋缩到 86% 并裁成低帮，裤脚下放约 4 厘米，衣摆外扩收窄，肤色进一步调暖。这些都在载入时由 `actor.js` 与 `character/wardrobe.js` 完成，`character/draven.vrm` 未改动。

## v15 的盘腿坐、坐地站起与站立待机（现成动画数据）

`character/sit-clips.js` 中的 `sitIdle`、`standUp`、`standIdle` 由下列现成动画重定向到 `character/draven.vrm` 的 VRM Humanoid 骨骼，不含自制关键帧。重定向逐关节保留源骨骼的世界旋转，不做 IK；骨盆高度在加长 2.5% 的腿上按蒙皮网格贴地。

- 盘腿坐 `sitIdle`：Mesh2Motion 动画库 `meditate.glb` 的 “Meditate” 片段（0–1.4 s）。[Mesh2Motion](https://mesh2motion.org/) / [GitHub](https://github.com/scottpetrovic/mesh2motion-app)。许可 CC0 1.0（随附 `LICENSE-CC0.MD`）。
- 坐地站起 `standUp`、站立待机 `standIdle`：Quaternius《Universal Animation Library》（作者 @Quaternius）`UAL1.glb` 的 “GroundSit_Exit” 源帧 3–65 与 “Idle_Loop” 0–2.5 s。[Universal Animation Library](https://quaternius.com/packs/universalanimationlibrary.html) / [Animation Viewer](https://quaternius.com/animviewer.html)。许可 CC0 1.0 Universal 公共领域贡献（随附 `License.txt`）。
- `standUp` 开头用约 0.5 s 的逐骨骼球面插值从盘腿坐过渡到 GroundSit_Exit，左腿晚 0.2 s 动以免两条小腿互穿；源片段中手撑地前的停顿已平滑加速，末尾静止段已截去，最后 0.33 s 过渡到 `standIdle` 首帧。
- CC0 不要求署名，这里仍注明来源以便追溯。

| 文件 | SHA-256 |
| --- | --- |
| UAL1.glb（源文件，未随站点分发） | `d1cb4537efa4c06a953ca951e5935062f88c2580ac68e45045592d587bddb43d` |
| meditate.glb（源文件，未随站点分发） | `d9102b6851bc15f5b646b908ec7ae8e5750bbeb602924eb5cb9805f0e24a31ce` |
| intro/character/sit-clips.js | `2aac0d296ed291766239b79d0a9075178eddebbbae07aa6d68a7a8af4e27f352` |
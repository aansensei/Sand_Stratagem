// Bilingual Localization Engine (Vietnamese `vi` & English `en`).
// Saves preference in localStorage (default `vi`), updates DOM attributes live,
// and notifies subscribers (Canvas HUD, active modals, floating combat text) without reset.

import { CAMPAIGN_STRINGS } from '../data/campaignStrings.js';

const STORAGE_KEY = 'sand_stratagem_lang';

export const DICTIONARY = {
  vi: {
    'game.title': 'Sand Stratagem',
    'game.subtitle': 'Binh Tiên Sa Bàn Đồ',
    'game.tagline': 'Điểm binh cân lương, bày binh bố trận, tung kỳ kế phá thành Sở trên sa bàn cổ.',

    'common.back': 'Quay Lại',
    'common.cancel': 'Hủy',
    'common.confirm': 'Đồng Ý',
    'common.close': 'Đóng',
    'common.more': 'Thêm',
    'menu.campaign': 'Chiến Dịch',
    'menu.campaign_desc': 'Hai mươi bốn trận công thành, hạ xong trận này mới mở trận kế.',
    'menu.skirmish': 'Diễn Tập Sa Bàn',
    'menu.skirmish_desc': 'Sa bàn sinh theo mã thế trận, quân Sở tự bày binh.',
    'menu.guide': 'Binh Pháp Nhập Môn',
    'menu.guide_desc': 'Điểm binh, bày trận và tung kế.',
    'menu.settings': 'Thiết Lập',
    'menu.settings_desc': 'Ngôn ngữ, âm lượng và đồ họa.',
    'menu.hint_choose': 'Chọn',
    'menu.hint_confirm': 'Xác nhận',
    'campaign.title': 'Trường Quyển Chiến Dịch',
    'skirmish.seed_label': 'Mã Thế Trận',
    'skirmish.seed_error': 'Mã gồm 3 đến 12 chữ, số hoặc dấu gạch nối.',
    'skirmish.enter': 'Khai Trận Với Mã Này',
    'settings.lang': 'Ngôn Ngữ',
    'settings.volume': 'Âm Lượng',
    'settings.volume_desc': 'Trống trận, dây nỏ và binh khí.',
    'settings.quality': 'Đồ Họa',
    'settings.quality_desc': 'Độ nét lớp mực trên sa bàn.',
    'settings.high': 'Cao',
    'settings.med': 'Vừa',
    'settings.low': 'Nhẹ',
    'war.zoom_in': 'Phóng to',
    'war.zoom_out': 'Thu nhỏ',
    'war.fit': 'Vừa Khung',
    'war.hide_ledger': 'Ẩn Sổ',
    'war.show_ledger': 'Hiện Sổ',
    'war.board_label': 'Sa bàn 14 nhân 9 ô',
    'deploy.take_back': 'Rút Đạo Đang Chọn',
    'pause.title': 'Tạm Dừng',
    'pause.resume': 'Tiếp Tục Trận Đánh',
    'pause.menu': 'Về Sa Bàn Chính',
    'confirm.retreat': 'Thu quân lúc này được tính là thua trận này.',
    'confirm.leave': 'Rời sa bàn này? Tiến độ đang dở sẽ mất.',

    'menu.select_campaign': 'Chọn Chiến Dịch & Sa Bàn',
    'menu.start_campaign': 'Khai Trận',
    'menu.how_to_play': 'Binh Pháp Nhập Môn',
    'menu.audio_on': 'Âm Thanh: Bật',
    'menu.audio_off': 'Âm Thanh: Tắt',
    'menu.guide_title': 'Binh Pháp Cốt Lõi',
    'menu.guide_1': '1. Điểm Binh & Cân Lương: Chiêu mộ bộ binh, thiết kỵ (tốn gấp đôi lương), nỏ cung và xung xa. Chọn số ngày vây thành để làm suy yếu cổng và sĩ khí quân Sở.',
    'menu.guide_2': '2. Bày Binh Bố Trận: Đặt quân bên cánh trái. Tận dụng rừng để ẩn nấp, đồi cao tăng tầm bắn, và xếp quân lưng tựa sông để kích hoạt Bối Thủy Nhất Chiến (+35% công, bất khuất).',
    'menu.guide_3': '3. Khai Chiến & Tung Kế: Trận đánh diễn ra tự động thời gian thực. Tung 3 kế sách đúng thời điểm để đánh sập sĩ khí địch và đoạt Soái Kỳ.',
    'menu.close': 'Đóng',

    'hud.phase.MENU': 'Sa Bàn Chính',
    'hud.phase.LOGISTICS': 'Giai Đoạn 1: Điểm Binh & Cân Lương',
    'hud.phase.DEPLOYMENT': 'Giai Đoạn 2: Bày Binh Bố Trận',
    'hud.phase.BATTLE': 'Giai Đoạn 3: Khai Chiến & Tung Kế',
    'hud.phase.RESULT': 'Báo Cáo Chiến Công',
    'hud.seed': 'Thế Trận',
    'hud.new_seed': 'Đổi Thế Trận',
    'hud.menu_btn': 'Về Sa Bàn',
    'hud.gold': 'Vàng',
    'hud.provisions': 'Lương Thảo',
    'hud.army_count': 'Quân Số',
    'hud.besiege_days': 'Vây Thành',
    'hud.day_unit': 'Ngày',

    'stage.chencang.name': '1. Cửa Ải Trần Thương',
    'stage.chencang.subtitle': 'Ám Độ Trần Thương',
    'stage.chencang.brief': 'Đường sạn đạo đã bị thiêu rụi, quân Sở phòng thủ nghiêm ngặt tại cửa ải đá hẹp. Dùng rừng hai bên làm bàn đạp đánh thọc sườn và phá cổng thành.',
    'stage.jingxing.name': '2. Bờ Sông Tỉnh Hình',
    'stage.jingxing.subtitle': 'Bối Thủy Nhất Chiến',
    'stage.jingxing.brief': 'Con sông chảy xiết chặn ngay sau lưng quân Hán. Đặt quân tựa lưng vào sông để kích hoạt Tử Địa: quyết chiến một mất một còn giành lấy hai bến cạn.',
    'stage.gaixia.name': '3. Thành Trì Cai Hạ',
    'stage.gaixia.subtitle': 'Tứ Diện Sở Ca',
    'stage.gaixia.brief': 'Đại bản doanh cuối cùng của Hạng Vũ với hai lớp tường thành, hai cổng lớn và rừng sâu bao quanh. Phá vỡ sĩ khí quân Sở bằng vây thành và Tứ Diện Sở Ca.',
    'stage.skirmish.name': '4. Diễn Tập Sa Bàn',
    'stage.skirmish.subtitle': 'Thế Trận Ngẫu Nhiên Theo Mã',
    'stage.skirmish.brief': 'Sa bàn chiến thuật sinh tự động từ Mã Thế Trận. Mỗi lần đổi mã sẽ tạo địa hình, binh chủng và binh pháp quân Sở hoàn toàn mới.',

    'unit.infantry.name': 'Khiên Bộ Binh',
    'unit.infantry.role': 'Giáp dày, chắn tên cho đồng minh, giữ cửa ải & chống kỵ binh xung phong trực diện.',
    'unit.cavalry.name': 'Thiết Kỵ Binh',
    'unit.cavalry.role': 'Cơ động cao, đánh thọc sườn gây +85% chấn động sĩ khí. Tốn gấp đôi lương thảo.',
    'unit.archer.name': 'Nỏ Cung Thủ',
    'unit.archer.role': 'Tầm bắn xa, tăng mạnh uy lực trên Đồi Cao & Tường Thành. Rất yếu khi cận chiến.',
    'unit.siege_ram.name': 'Xung Xa',
    'unit.siege_ram.role': 'Gây sát thương cực lớn lên Cổng Thành. Di chuyển chậm, cần bộ binh hộ tống.',

    'logistics.title': 'Hội Nghị Quân Lương & Vây Thành',
    'logistics.recruit_title': 'Chiêu Mộ Binh Chủng',
    'logistics.siege_title': 'Mưu Lược Tiền Chiến',
    'logistics.besiege_label': 'Số Ngày Vây Thành',
    'logistics.besiege_effect': 'Cổng Sở -{gatePct}% máu • Sĩ khí Sở -{moraleLoss} • Tốn thêm {cost} Lương',
    'logistics.starving_warn': 'Cảnh báo: Thiếu lương thảo! Quân Hán sẽ bắt đầu trận với -20% Sĩ Khí.',
    'logistics.scout_btn': 'Phái Thám Mã ({cost} Vàng)',
    'logistics.scout_done': 'Thám Mã Đã Trinh Sát Rừng & Nội Thành',
    'logistics.scout_desc': 'Làm lộ diện quân Sở phục kích trong rừng và sau tường thành trước khi bố trận.',
    'logistics.scout_report_title': 'Mật Báo Thám Mã',
    'logistics.scout_hint_hidden': 'Chi trả vàng phái thám mã để soi rõ phục binh ẩn mình trong sương mù.',
    'logistics.proceed_deploy': 'Sang Bày Binh Bố Trận →',
    'logistics.need_unit': 'Cần chiêu mộ ít nhất 1 đạo quân.',
    'logistics.gold_short': 'Vàng',
    'logistics.prov_short': 'Lương',
    'logistics.upkeep_note': 'Tiêu hao',
    'logistics.reset_army': 'Giải Tán',

    'deploy.title': 'Bày Binh Bố Trận',
    'deploy.instructions': 'Chọn đạo quân rồi chạm ô bên Hán để đặt. Chạm đạo đã đặt để chọn, hoặc kéo sang ô khác.',
    'deploy.reserves': 'Quân Dự Bị Chưa Triển Khai',
    'deploy.all_deployed': 'Toàn bộ quân đã vào vị trí!',
    'deploy.auto_deploy': 'Tự Xếp Đội Hình',
    'deploy.clear_deploy': 'Thu Hồi Tất Cả',
    'deploy.back_logistics': '← Về Điểm Binh',
    'deploy.start_battle': 'Trống Trận Khai Chiến!',
    'deploy.need_deployed': 'Hãy đặt ít nhất 1 đạo quân lên sa bàn.',
    'deploy.death_ground_badge': 'BỐI THỦY: +35% Công, Không Vỡ Trận, +15% Sát Thương Nhận',
    'deploy.hover_prompt': 'Chạm hoặc rê lên một ô để xem địa hình.',
    'deploy.fog_label': 'Nghi Binh (?): Ẩn trong rừng/thành',
    'deploy.enemy_flag': 'Soái Kỳ Quân Sở (Chiếm để toàn thắng)',
    'deploy.gate_hp': 'Cổng Thành: {hp}/{maxHp} HP',

    'terrain.plain.name': 'Bình Nguyên',
    'terrain.plain.desc': 'Địa hình trống trải, di chuyển và tác chiến tiêu chuẩn.',
    'terrain.river.name': 'Sông Lớn',
    'terrain.river.desc': 'Không thể vượt qua. Quân Hán đứng sát bờ phía trước sông kích hoạt Bối Thủy Nhất Chiến.',
    'terrain.ford.name': 'Bến Cạn',
    'terrain.ford.desc': 'Lối vượt sông duy nhất. Giảm tốc độ di chuyển và dễ trúng tên.',
    'terrain.forest.name': 'Rừng Rậm',
    'terrain.forest.desc': 'Ẩn thân khỏi địch (>2 ô), giảm 30% sát thương tên, làm chậm Thiết Kỵ.',
    'terrain.hill.name': 'Đồi Cao',
    'terrain.hill.desc': 'Nỏ Cung +25% tầm bắn và +25% sát thương. Kỵ binh xung phong xuống dốc mạnh hơn.',
    'terrain.wall.name': 'Tường Thành',
    'terrain.wall.desc': 'Chặn đường tiến quân. Cung thủ đứng trên tường được +30% tầm, +30% công và giảm 55% tên địch.',
    'terrain.gate.name': 'Cổng Thành',
    'terrain.gate.desc': 'Cửa vào nội thành. Cần Xung Xa phá vỡ để tiến vào đoạt Soái Kỳ.',

    'battle.controls': 'Điều Khiển Nhịp Trận',
    'battle.pause': 'Tạm Dừng',
    'battle.resume': 'Tiếp Tục',
    'battle.speed_1x': '1x',
    'battle.speed_2x': '2x',
    'battle.stratagems': 'Kế Sách',
    'battle.stratagem_target': 'Chạm một ô để tung kế: {name} (chạm vào đây để hủy)',
    'battle.stratagem_used': 'Đã Dùng',
    'battle.stratagem_ready': 'Sẵn Sàng',
    'battle.han_forces': 'Quân Hán',
    'battle.chu_forces': 'Quân Sở',
    'battle.gate_status': 'Cổng Thành',
    'battle.gate_breached': 'ĐÃ VỠ!',
    'battle.flag_status': 'Soái Kỳ',
    'battle.retreat': 'Thu Quân',

    'stratagem.decoy.name': 'Ám Độ Trần Thương',
    'stratagem.decoy.short': 'Nghi Binh',
    'stratagem.decoy.desc': 'Dựng cờ giả & khói lửa tại ô chọn trong 6 giây, dụ cung thủ và quân Sở lân cận rời vị trí.',
    'stratagem.ambush.name': 'Phục Binh Tứ Phía',
    'stratagem.ambush.short': 'Phục Kích',
    'stratagem.ambush.desc': 'Tức thì ban +50% tốc độ và đòn chấn động sĩ khí trong 5 giây cho quân Hán đang ẩn nấp hoặc đánh sườn.',
    'stratagem.chu_songs.name': 'Tứ Diện Sở Ca',
    'stratagem.chu_songs.short': 'Sở Ca',
    'stratagem.chu_songs.desc': 'Khúc ca nước Sở vang dội phạm vi rộng, làm giảm 25 Sĩ Khí quân Sở (tăng mạnh với quân đang thương vong/bị vây).',

    'callout.routed': 'VỠ TRẬN!',
    'callout.death_ground': 'BỐI THỦY!',
    'callout.ambush': 'PHỤC KÍCH!',
    'callout.flank': 'THỌC SƯỜN!',
    'callout.gate_breached': 'VỠ CỔNG THÀNH!',
    'callout.decoy': 'NGHI BINH!',
    'callout.chu_songs': 'TỨ DIỆN SỞ CA!',
    'callout.flag_captured': 'ĐOẠT SOÁI KỲ!',
    'callout.starving': 'THIẾU LƯƠNG!',
    'callout.braced': 'CHỐNG KỴ!',

    'doctrine.IRON_WALL.name': 'Thiết Bích Thủ Thành',
    'doctrine.IRON_WALL.desc': 'Quân Sở dồn khiên bộ binh bịt chặt cổng thành và bến cạn, nỏ cung trấn giữ mặt tường.',
    'doctrine.HAMMER_AND_ANVIL.name': 'Kỳ Chính Tương Sinh',
    'doctrine.HAMMER_AND_ANVIL.desc': 'Trung quân mỏng để dụ địch, thiết kỵ ẩn phục hai cánh rừng chờ thời cơ đánh bọc hậu.',
    'doctrine.KILL_ZONE.name': 'Vạn Tiễn Tề Phát',
    'doctrine.KILL_ZONE.desc': 'Tập trung hỏa lực nỏ cung tối đa trên tường và đồi cao phủ kín cửa ngõ.',
    'doctrine.XIANG_YU_VANGUARD.name': 'Bá Vương Đột Kích',
    'doctrine.XIANG_YU_VANGUARD.desc': 'Bố trí kỵ binh và bộ binh tinh nhuệ ngay ngoài thành để tốc chiến phá hủy xung xa.',
    'doctrine.DECEPTIVE_TRAP.name': 'Hư Thực Trận',
    'doctrine.DECEPTIVE_TRAP.desc': 'Cố ý bỏ lỏng một hướng để nhử địch, giấu phục binh dày đặc ngay phía sau cổ chai.',

    'scout.IRON_WALL.north': 'Thám báo: Khiên bộ binh Sở xếp lớp dày đặc trước cổng và mạn bắc; tường thành ken đặc nỏ cung.',
    'scout.IRON_WALL.south': 'Thám báo: Quân Sở gia cố phòng tuyến kiên cố ở cổng và cánh nam, sẵn sàng tử thủ.',
    'scout.HAMMER_AND_ANVIL.north': 'Thám báo: Trung lộ quân Sở có vẻ thưa thớt, nhưng dấu vó thiết kỵ dày đặc ở cánh rừng phía bắc...',
    'scout.HAMMER_AND_ANVIL.south': 'Thám báo: Cẩn trọng cánh nam! Thiết kỵ Sở đang ém quân trong rừng chờ đánh úp hậu phương.',
    'scout.KILL_ZONE.north': 'Thám báo: Cung thủ Sở chiếm kín mặt tường và điểm cao phía bắc, tiến quân thẳng mặt sẽ gặp mưa tên.',
    'scout.KILL_ZONE.south': 'Thám báo: Đồi cao và tường thành phía nam đầy ắp nỏ thủ Sở đang ngắm sẵn cửa ngõ.',
    'scout.XIANG_YU_VANGUARD.north': 'Thám báo: Cờ Bá Vương xuất hiện ngoài thành! Tiền phong Sở đang dàn quân sẵn sàng xung kích từ cánh bắc.',
    'scout.XIANG_YU_VANGUARD.south': 'Thám báo: Quân Sở không chịu cố thủ: thiết kỵ và bộ binh đang áp sát bên ngoài cổng phía nam.',
    'scout.DECEPTIVE_TRAP.north': 'Thám báo: Cánh bắc trông sơ hở bất thường, nhưng khói bếp và dấu chân cho thấy phục binh đang chờ sau cổ chai.',
    'scout.DECEPTIVE_TRAP.south': 'Thám báo: Cổng nam dường như ít quân gác, song nội thành và rừng sát vách ẩn giấu sát cơ.',

    'result.victory': 'ĐẠI THẮNG!',
    'result.defeat': 'THẤT BẠI!',
    'result.victory_flag': 'Quân Hán đã đoạt được Soái Kỳ giữa đại bản doanh Sở!',
    'result.victory_rout': 'Toàn bộ quân Sở đã bị tiêu diệt hoặc tan rã vỡ trận!',
    'result.defeat_msg': 'Đội quân Hán đã gục ngã trước phòng tuyến kiên cố của quân Sở.',
    'result.rank_label': 'Đánh Giá Quân Công',
    'result.rank.god_of_war': 'Binh Tiên',
    'result.rank.grand_general': 'Danh Tướng',
    'result.rank.strategist': 'Tham Mưu',
    'result.rank.defeated': 'Bại Tướng',
    'result.doctrine_revealed': 'Binh Pháp Quân Sở Đã Lộ',
    'result.stat.gold_eff': 'Vàng Tiết Kiệm',
    'result.stat.prov_eff': 'Lương Còn Lại',
    'result.stat.han_loss': 'Thương Vong Hán',
    'result.stat.chu_loss': 'Địch Bị Hạ / Vỡ Trận',
    'result.stat.duration': 'Thời Gian Giao Tranh',
    'result.replay_same': 'Đánh Lại Thế Trận Này',
    'result.replay_new': 'Đổi Thế Trận Mới',
    'result.next_stage': 'Chiến Dịch Tiếp Theo →',
    'result.back_menu': 'Về Sa Bàn Chính',
  },

  en: {
    'game.title': 'Sand Stratagem',
    'game.subtitle': 'The Warsage’s War Table',
    'game.tagline': 'Weigh gold and rations, read the terrain, and spring your stratagems across the ancient war table.',

    'common.back': 'Back',
    'common.cancel': 'Cancel',
    'common.confirm': 'Confirm',
    'common.close': 'Close',
    'common.more': 'More',
    'menu.campaign': 'Campaign',
    'menu.campaign_desc': 'Twenty four sieges. Each victory opens the next one.',
    'menu.skirmish': 'Skirmish',
    'menu.skirmish_desc': 'A seeded war table with its own Chu garrison.',
    'menu.guide': 'How to Play',
    'menu.guide_desc': 'Logistics, deployment and stratagems.',
    'menu.settings': 'Settings',
    'menu.settings_desc': 'Language, volume and graphics.',
    'menu.hint_choose': 'Choose',
    'menu.hint_confirm': 'Confirm',
    'campaign.title': 'Campaign Handscroll',
    'skirmish.seed_label': 'Battle Seed',
    'skirmish.seed_error': 'A seed is 3 to 12 letters, digits or hyphens.',
    'skirmish.enter': 'Fight on This Seed',
    'settings.lang': 'Language',
    'settings.volume': 'Volume',
    'settings.volume_desc': 'War drums, crossbows and steel.',
    'settings.quality': 'Graphics',
    'settings.quality_desc': 'Sharpness of the ink on the war table.',
    'settings.high': 'High',
    'settings.med': 'Medium',
    'settings.low': 'Light',
    'war.zoom_in': 'Zoom in',
    'war.zoom_out': 'Zoom out',
    'war.fit': 'Fit',
    'war.hide_ledger': 'Hide Ledger',
    'war.show_ledger': 'Show Ledger',
    'war.board_label': 'War table, 14 by 9 tiles',
    'deploy.take_back': 'Take Back Selected',
    'pause.title': 'Paused',
    'pause.resume': 'Resume Battle',
    'pause.menu': 'Main Menu',
    'confirm.retreat': 'Withdrawing now counts as losing this battle.',
    'confirm.leave': 'Leave this war table? Unfinished progress is lost.',

    'menu.select_campaign': 'Select Campaign & War Table',
    'menu.start_campaign': 'Enter Council',
    'menu.how_to_play': 'Art of War Primer',
    'menu.audio_on': 'Audio: On',
    'menu.audio_off': 'Audio: Off',
    'menu.guide_title': 'Core Principles',
    'menu.guide_1': '1. Logistics & Siege Council: Recruit Infantry, Heavy Cavalry (2x provisions upkeep), Crossbowmen, and Siege Rams. Besiege for 0–3 days to weaken enemy gates and morale.',
    'menu.guide_2': '2. War-Table Deployment: Place forces on the left. Use forests for ambush cover, hills for archer range, and position units with a river directly at their back for Death Ground (+35% ATK, unbreakable).',
    'menu.guide_3': '3. Real-Time Battle & Stratagems: Combat resolves autonomously. Trigger 3 stratagems at decisive moments to shatter Chu morale and seize the Command Flag.',
    'menu.close': 'Close',

    'hud.phase.MENU': 'War Table',
    'hud.phase.LOGISTICS': 'Phase 1: Logistics & Siege Council',
    'hud.phase.DEPLOYMENT': 'Phase 2: War-Table Deployment',
    'hud.phase.BATTLE': 'Phase 3: Real-Time Siege & Stratagems',
    'hud.phase.RESULT': 'After-Action Report',
    'hud.seed': 'Battle Seed',
    'hud.new_seed': 'New Seed',
    'hud.menu_btn': 'Main Menu',
    'hud.gold': 'Gold',
    'hud.provisions': 'Provisions',
    'hud.army_count': 'Units',
    'hud.besiege_days': 'Besiege',
    'hud.day_unit': 'Days',

    'stage.chencang.name': '1. Chencang Pass',
    'stage.chencang.subtitle': 'The Feint at Chencang',
    'stage.chencang.brief': 'With the gallery roads burned, Chu holds the narrow stone pass. Use the flanking woods to envelop the gate defenders and breach the fortress.',
    'stage.jingxing.name': '2. Jingxing Riverbank',
    'stage.jingxing.subtitle': 'Back to the River',
    'stage.jingxing.brief': 'A rushing river seals the rear of the Han army. Deploy with backs against the water to trigger Death Ground and force the two shallow fords.',
    'stage.gaixia.name': '3. Gaixia Fortress',
    'stage.gaixia.subtitle': 'Songs of Chu',
    'stage.gaixia.brief': 'Xiang Yu’s final fortified citadel with twin gates, elevated battlements, and surrounding forests. Starve their resolve and break them with Songs of Chu.',
    'stage.skirmish.name': '4. War Table Skirmish',
    'stage.skirmish.subtitle': 'Seeded Procedural Battlefield',
    'stage.skirmish.brief': 'A procedurally generated tactical battlefield tied to your Battle Seed. Roll a new seed to face fresh terrain, armies, and Chu doctrines.',

    'unit.infantry.name': 'Shield Infantry',
    'unit.infantry.role': 'Heavy frontal armor, shields nearby allies from arrows, holds chokepoints & braces against cavalry.',
    'unit.cavalry.name': 'Heavy Cavalry',
    'unit.cavalry.role': 'Fast flanker with +85% morale shock on flank/rear charges. Costs 2x provisions upkeep.',
    'unit.archer.name': 'Crossbowmen',
    'unit.archer.role': 'Long range with strong bonuses on Hills & Walls. Fragile if caught in melee.',
    'unit.siege_ram.name': 'Siege Ram',
    'unit.siege_ram.role': 'Massive bonus damage against City Gates. Slow and requires infantry escort.',

    'logistics.title': 'Logistics & Siege Council',
    'logistics.recruit_title': 'Recruit Forces',
    'logistics.siege_title': 'Pre-Battle Strategy',
    'logistics.besiege_label': 'Days to Besiege',
    'logistics.besiege_effect': 'Enemy Gate -{gatePct}% HP • Chu Morale -{moraleLoss} • Extra {cost} Provisions',
    'logistics.starving_warn': 'Warning: Negative provisions! Han army will start starving (-20% Morale).',
    'logistics.scout_btn': 'Send Scouts ({cost} Gold)',
    'logistics.scout_done': 'Scouts Dispatched: Ambushers Revealed',
    'logistics.scout_desc': 'Reveals hidden Chu units concealed in forests or behind city walls before deployment.',
    'logistics.scout_report_title': 'Scout Intelligence',
    'logistics.scout_hint_hidden': 'Spend Gold on Scouts to unmask hidden enemy positions in the fog of war.',
    'logistics.proceed_deploy': 'Proceed to Deployment →',
    'logistics.need_unit': 'Recruit at least 1 unit first.',
    'logistics.gold_short': 'Gold',
    'logistics.prov_short': 'Prov',
    'logistics.upkeep_note': 'Upkeep',
    'logistics.reset_army': 'Clear Roster',

    'deploy.title': 'War-Table Deployment',
    'deploy.instructions': 'Pick a squad, then tap a Han tile to place it. Tap a placed squad to select it, or drag it to another tile.',
    'deploy.reserves': 'Undeployed Reserves',
    'deploy.all_deployed': 'All recruited units are deployed!',
    'deploy.auto_deploy': 'Auto-Deploy',
    'deploy.clear_deploy': 'Recall All',
    'deploy.back_logistics': '← Back to Council',
    'deploy.start_battle': 'Sound the War Drums!',
    'deploy.need_deployed': 'Deploy at least 1 unit onto the board.',
    'deploy.death_ground_badge': 'DEATH GROUND: +35% ATK, Immune to Rout, +15% Damage Taken',
    'deploy.hover_prompt': 'Tap or hover a tile to read the terrain.',
    'deploy.fog_label': 'Unknown (?): Concealed in Forest/Fortress',
    'deploy.enemy_flag': 'Chu Command Flag (Capture to Win)',
    'deploy.gate_hp': 'City Gate: {hp}/{maxHp} HP',

    'terrain.plain.name': 'Plains',
    'terrain.plain.desc': 'Open ground with standard movement and combat.',
    'terrain.river.name': 'River',
    'terrain.river.desc': 'Impassable water. Han units deployed directly in front of a River trigger Death Ground.',
    'terrain.ford.name': 'Shallow Ford',
    'terrain.ford.desc': 'Crossable river shallows. Slows movement and exposes units to arrows.',
    'terrain.forest.name': 'Forest',
    'terrain.forest.desc': 'Conceals units (>2 tiles away), reduces arrow damage by 30%, slows Heavy Cavalry.',
    'terrain.hill.name': 'High Ground',
    'terrain.hill.desc': 'Archers gain +25% range and +25% damage. Grants downhill charge bonus.',
    'terrain.wall.name': 'Fortress Wall',
    'terrain.wall.desc': 'Blocks movement. Archers atop walls gain +30% range, +30% damage, and 55% arrow cover.',
    'terrain.gate.name': 'City Gate',
    'terrain.gate.desc': 'Blocks access to the inner fortress. Breach with a Siege Ram to reach the Command Flag.',

    'battle.controls': 'Battle Speed',
    'battle.pause': 'Pause',
    'battle.resume': 'Resume',
    'battle.speed_1x': '1x',
    'battle.speed_2x': '2x',
    'battle.stratagems': 'Stratagems',
    'battle.stratagem_target': 'Tap a tile to cast: {name} (tap here to cancel)',
    'battle.stratagem_used': 'Used',
    'battle.stratagem_ready': 'Ready',
    'battle.han_forces': 'Han Forces',
    'battle.chu_forces': 'Chu Forces',
    'battle.gate_status': 'City Gate',
    'battle.gate_breached': 'BREACHED!',
    'battle.flag_status': 'Command Flag',
    'battle.retreat': 'Withdraw',

    'stratagem.decoy.name': 'Feint at Chencang',
    'stratagem.decoy.short': 'Decoy Banner',
    'stratagem.decoy.desc': 'Spawns a phantom vanguard banner & smoke for 6s, taunting nearby Chu archers and patrols.',
    'stratagem.ambush.name': 'Four-Sided Ambush',
    'stratagem.ambush.short': 'Spring Ambush',
    'stratagem.ambush.desc': 'Instantly grants concealed or flanking Han units +50% speed and guaranteed morale-shock strikes for 5s.',
    'stratagem.chu_songs.name': 'Songs of Chu',
    'stratagem.chu_songs.short': 'Songs of Chu',
    'stratagem.chu_songs.desc': 'Haunting homeland melodies drain 25 Morale in a wide radius (extra effective on weakened/besieged foes).',

    'callout.routed': 'ROUTED!',
    'callout.death_ground': 'DEATH GROUND!',
    'callout.ambush': 'AMBUSH!',
    'callout.flank': 'FLANKED!',
    'callout.gate_breached': 'GATE BREACHED!',
    'callout.decoy': 'DECOY!',
    'callout.chu_songs': 'SONGS OF CHU!',
    'callout.flag_captured': 'FLAG CAPTURED!',
    'callout.starving': 'STARVING!',
    'callout.braced': 'BRACED!',

    'doctrine.IRON_WALL.name': 'Iron Wall Defense',
    'doctrine.IRON_WALL.desc': 'Heavy shield infantry seal the gates and fords while crossbows stack the battlements.',
    'doctrine.HAMMER_AND_ANVIL.name': 'Hammer & Anvil',
    'doctrine.HAMMER_AND_ANVIL.desc': 'A lean center baits your advance while concealed cavalry wait on the wooded flanks.',
    'doctrine.KILL_ZONE.name': 'Rain of Arrows',
    'doctrine.KILL_ZONE.desc': 'Maximizes crossbowmen on walls and hills to saturate the main chokepoints.',
    'doctrine.XIANG_YU_VANGUARD.name': 'Hegemon’s Vanguard',
    'doctrine.XIANG_YU_VANGUARD.desc': 'Aggressive forward deployment outside the walls to rush and shatter Han siege rams early.',
    'doctrine.DECEPTIVE_TRAP.name': 'Empty Fort Trap',
    'doctrine.DECEPTIVE_TRAP.desc': 'Leaves one approach deceptively light while packing hidden ambushers behind the choke.',

    'scout.IRON_WALL.north': 'Scout Report: Chu shield walls are densely braced along the gate and northern approach, backed by battlements.',
    'scout.IRON_WALL.south': 'Scout Report: Heavy Chu infantry have locked down the gate and southern defenses for a protracted stand.',
    'scout.HAMMER_AND_ANVIL.north': 'Scout Report: The Chu center looks thin, yet heavy hoofprints suggest cavalry massing in the northern woods...',
    'scout.HAMMER_AND_ANVIL.south': 'Scout Report: Watch the southern flank. Chu heavy cavalry are hiding near the treeline to sweep your rear.',
    'scout.KILL_ZONE.north': 'Scout Report: Chu crossbowmen crowd the northern walls and ridge; a direct march will face a storm of bolts.',
    'scout.KILL_ZONE.south': 'Scout Report: Southern battlements and high ground bristle with Chu crossbows covering every crossing.',
    'scout.XIANG_YU_VANGUARD.north': 'Scout Report: The Hegemon’s vanguard is arrayed outside the walls on the northern flank. Prepare for an immediate charge!',
    'scout.XIANG_YU_VANGUARD.south': 'Scout Report: Chu refuses to wait behind stone; elite cavalry and infantry are poised to sally from the south.',
    'scout.DECEPTIVE_TRAP.north': 'Scout Report: The northern lane appears oddly undefended, yet smoke and tracks betray ambushers right behind the choke.',
    'scout.DECEPTIVE_TRAP.south': 'Scout Report: The southern gate looks lightly held, but scouts suspect a coiled trap just beyond the breach.',

    'result.victory': 'VICTORY!',
    'result.defeat': 'DEFEAT!',
    'result.victory_flag': 'Han forces have captured the Chu Command Flag inside the citadel!',
    'result.victory_rout': 'All Chu combat forces have been eliminated or routed from the field!',
    'result.defeat_msg': 'The Han expedition has collapsed against the Chu defenses.',
    'result.rank_label': 'Military Merit Rank',
    'result.rank.god_of_war': 'God of War',
    'result.rank.grand_general': 'Grand General',
    'result.rank.strategist': 'Strategist',
    'result.rank.defeated': 'Routed',
    'result.doctrine_revealed': 'Enemy Doctrine Revealed',
    'result.stat.gold_eff': 'Gold Saved',
    'result.stat.prov_eff': 'Provisions Left',
    'result.stat.han_loss': 'Han Casualties',
    'result.stat.chu_loss': 'Chu Defeated / Routed',
    'result.stat.duration': 'Battle Duration',
    'result.replay_same': 'Replay This Seed',
    'result.replay_new': 'Roll New Seed',
    'result.next_stage': 'Next Campaign →',
    'result.back_menu': 'Return to Menu',
  },
};

class I18nManager {
  constructor() {
    this.lang = this._loadInitialLang();
    this.listeners = new Set();
  }

  _loadInitialLang() {
    try {
      if (typeof localStorage !== 'undefined') {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved === 'vi' || saved === 'en') return saved;
      }
    } catch {
      // Ignore storage restrictions
    }
    return 'vi';
  }

  getLang() {
    return this.lang;
  }

  setLang(lang) {
    if (lang !== 'vi' && lang !== 'en') return;
    if (this.lang === lang) return;
    this.lang = lang;
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(STORAGE_KEY, lang);
      }
    } catch {
      // Ignore storage restrictions
    }
    this.applyToDOM();
    for (const cb of this.listeners) {
      cb(lang);
    }
  }

  toggle() {
    this.setLang(this.lang === 'vi' ? 'en' : 'vi');
  }

  onChange(callback) {
    this.listeners.add(callback);
    return () => this.listeners.delete(callback);
  }

  t(key, params = null) {
    const dict = DICTIONARY[this.lang] || DICTIONARY.vi;
    let text = dict[key];
    if (text === undefined) {
      text = DICTIONARY.en[key] ?? key;
    }
    if (params) {
      for (const [k, v] of Object.entries(params)) {
        text = text.replaceAll(`{${k}}`, String(v));
      }
    }
    return text;
  }

  applyToDOM(root = typeof document !== 'undefined' ? document : null) {
    if (!root) return;
    if (typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.lang = this.lang;
      document.title = this.t('game.title');
    }
    root.querySelectorAll('[data-i18n]').forEach((el) => {
      const key = el.getAttribute('data-i18n');
      if (key) el.textContent = this.t(key);
    });
    root.querySelectorAll('[data-i18n-title]').forEach((el) => {
      const key = el.getAttribute('data-i18n-title');
      if (key) el.setAttribute('title', this.t(key));
    });
    root.querySelectorAll('[data-lang-toggle]').forEach((btn) => {
      btn.setAttribute('data-active-lang', this.lang);
      const viSpan = btn.querySelector('.lang-vi');
      const enSpan = btn.querySelector('.lang-en');
      if (viSpan && enSpan) {
        viSpan.classList.toggle('active', this.lang === 'vi');
        enSpan.classList.toggle('active', this.lang === 'en');
      }
    });
  }
}

for (const lang of ['vi', 'en']) Object.assign(DICTIONARY[lang], CAMPAIGN_STRINGS[lang]);

export const i18n = new I18nManager();
export const t = (key, params) => i18n.t(key, params);

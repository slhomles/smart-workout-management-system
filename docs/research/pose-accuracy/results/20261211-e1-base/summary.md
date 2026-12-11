# Báo cáo đánh giá độ chính xác khớp

## Độ chính xác khớp (PCK / PDJ / NME)

| model_id | dataset | split | condition | protocol | detection_rate | pck_torso@0.05 | pck_torso@0.1 | pck_torso@0.2 | pck_bbox@0.2 | pck_fliptol@0.2 | pdj | nme_torso |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| blazepose-full@0.10.30+5134a3aad27a | coco_val2017 | val | clean | gt_crop | 0.8414 | 0.2952 | 0.5429 | 0.7096 | 0.7983 | 0.7179 | 0.6000 | 0.1501 |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | clean | full_frame | 0.9535 | 0.3950 | 0.6469 | 0.8226 | 0.8746 | 0.8294 | 0.6090 | 0.1560 |
| blazepose-heavy@0.10.30+64437af838a6 | penn_action | test | clean | full_frame | 0.9620 | 0.4386 | 0.6883 | 0.8461 | 0.8877 | 0.8503 | 0.5894 | 0.1506 |
| blazepose-lite@0.10.30+59929e1d1ee9 | penn_action | test | clean | full_frame | 0.9616 | 0.3446 | 0.5976 | 0.7966 | 0.8661 | 0.8056 | 0.5924 | 0.1714 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | coco_val2017 | val | clean | gt_crop | 0.9937 | 0.3110 | 0.6208 | 0.8419 | 0.9299 | 0.8469 | 0.7516 | 0.1769 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | clean | full_frame | 0.9836 | 0.3250 | 0.5835 | 0.7915 | 0.8539 | 0.8002 | 0.6350 | 0.3356 |
| yolov8s-pose@8.2.0+234314cd8baf | penn_action | test | clean | full_frame | 0.9893 | 0.3993 | 0.6701 | 0.8577 | 0.9078 | 0.8661 | 0.6886 | 0.2044 |

## Sai số góc theo phép đo

| model_id | condition | measurement | view | n | mae | rmse | bias | loa | coverage | r2 | insufficient |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:hip-knee-ankle | back | 106 | 13.2142 | 16.0754 | -10.3375 | [-34.5813, 13.9064] | 1.0000 | 0.9223 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:hip-knee-ankle | front | 471 | 16.4463 | 26.6247 | -12.1985 | [-58.6329, 34.2359] | 0.9731 | 0.6414 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:hip-knee-ankle | side | 1761 | 13.2394 | 22.4092 | 2.6161 | [-41.0180, 46.2501] | 0.8599 | 0.7030 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-elbow-wrist | back | 588 | 22.0732 | 37.4734 | 15.1354 | [-52.1122, 82.3831] | 0.9899 | 0.5650 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-elbow-wrist | front | 1001 | 21.9681 | 34.8715 | 13.5313 | [-49.4929, 76.5555] | 0.8851 | 0.5687 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-elbow-wrist | side | 1950 | 16.3618 | 27.2758 | 3.5964 | [-49.4110, 56.6038] | 0.8625 | 0.6731 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-ankle | back | 10 | 90.6360 | 106.1176 | -88.9480 | [-208.5131, 30.6171] | 0.8333 | 0.0308 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-ankle | front | 23 | 8.2435 | 9.9191 | 2.5157 | [-16.7129, 21.7442] | 0.3286 | 0.6425 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-ankle | side | 920 | 6.2744 | 8.4914 | 1.1938 | [-15.2931, 17.6806] | 0.8795 | 0.2171 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-knee | back | 619 | 9.4769 | 13.0307 | -6.4357 | [-28.6614, 15.7900] | 0.9184 | 0.8882 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-knee | front | 758 | 15.2025 | 24.2965 | -11.5416 | [-53.4745, 30.3912] | 0.8753 | 0.5420 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-knee | side | 1336 | 10.9775 | 17.6098 | -1.5905 | [-35.9776, 32.7965] | 0.8738 | 0.8195 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:hip-knee-ankle | back | 91 | 20.9320 | 31.8565 | -18.6289 | [-69.5596, 32.3018] | 0.8585 | 0.7118 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:hip-knee-ankle | front | 458 | 14.4980 | 22.1832 | -10.5626 | [-48.8383, 27.7130] | 0.9463 | 0.6747 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:hip-knee-ankle | side | 1597 | 10.8816 | 18.5718 | 1.2508 | [-35.0787, 37.5803] | 0.7798 | 0.8014 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:shoulder-elbow-wrist | back | 569 | 17.4930 | 30.2325 | 11.0771 | [-44.1064, 66.2607] | 0.9579 | 0.6682 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:shoulder-elbow-wrist | front | 903 | 16.1697 | 27.0209 | 8.7270 | [-41.4235, 58.8775] | 0.7984 | 0.7006 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:shoulder-elbow-wrist | side | 1847 | 14.1083 | 24.5508 | 1.8787 | [-46.1127, 49.8701] | 0.8169 | 0.7277 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:shoulder-hip-ankle | back | 0 | - | - | - | - | 0.0000 | - | true |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:shoulder-hip-ankle | front | 23 | 9.5961 | 12.2327 | 0.3709 | [-24.1328, 24.8746] | 0.3286 | 0.4468 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:shoulder-hip-ankle | side | 875 | 6.2477 | 9.5378 | 1.0984 | [-17.4820, 19.6788] | 0.8365 | 0.2157 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:shoulder-hip-knee | back | 540 | 9.4166 | 13.7125 | -6.0232 | [-30.1905, 18.1441] | 0.8012 | 0.8912 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:shoulder-hip-knee | front | 614 | 14.5088 | 21.6507 | -10.9100 | [-47.5937, 25.7738] | 0.7090 | 0.5639 | false |
| blazepose-heavy@0.10.30+64437af838a6 | clean | angle:shoulder-hip-knee | side | 1208 | 10.5490 | 16.2318 | -2.5265 | [-33.9660, 28.9131] | 0.7901 | 0.8520 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:hip-knee-ankle | back | 106 | 13.5973 | 19.3529 | -8.2927 | [-42.7285, 26.1430] | 1.0000 | 0.8494 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:hip-knee-ankle | front | 472 | 16.1101 | 23.5303 | -11.6855 | [-51.7583, 28.3873] | 0.9752 | 0.6729 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:hip-knee-ankle | side | 1689 | 17.4244 | 27.7812 | 7.2962 | [-45.2590, 59.8514] | 0.8247 | 0.5715 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:shoulder-elbow-wrist | back | 587 | 21.2319 | 36.9488 | 13.9349 | [-53.1942, 81.0639] | 0.9882 | 0.5481 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:shoulder-elbow-wrist | front | 978 | 25.8289 | 39.7141 | 16.3871 | [-54.5533, 87.3274] | 0.8647 | 0.4749 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:shoulder-elbow-wrist | side | 1932 | 19.1997 | 30.5602 | 3.3770 | [-56.1695, 62.9236] | 0.8545 | 0.5901 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:shoulder-hip-ankle | back | 11 | 105.9336 | 110.4645 | -105.9336 | [-170.3017, -41.5656] | 0.9167 | 0.4330 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:shoulder-hip-ankle | front | 29 | 9.9038 | 14.0311 | -3.0072 | [-30.3446, 24.3301] | 0.4143 | 0.3647 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:shoulder-hip-ankle | side | 951 | 6.7752 | 9.8976 | 1.0677 | [-18.2285, 20.3639] | 0.9092 | 0.1435 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:shoulder-hip-knee | back | 665 | 9.7056 | 16.5218 | -5.8500 | [-36.1575, 24.4576] | 0.9866 | 0.7612 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:shoulder-hip-knee | front | 747 | 15.0014 | 21.9577 | -11.3005 | [-48.2253, 25.6243] | 0.8626 | 0.5812 | false |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | angle:shoulder-hip-knee | side | 1309 | 12.7303 | 19.6495 | 0.6003 | [-37.9093, 39.1100] | 0.8561 | 0.7661 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | back | 106 | 11.0073 | 16.7719 | 2.4227 | [-30.2600, 35.1054] | 1.0000 | 0.8557 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | front | 474 | 12.7542 | 18.1189 | 6.0883 | [-27.3951, 39.5718] | 0.9793 | 0.6576 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | side | 1817 | 11.4238 | 17.1021 | 6.0267 | [-25.3517, 37.4051] | 0.8872 | 0.8283 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | back | 593 | 20.3819 | 30.9388 | 14.9815 | [-38.1197, 68.0827] | 0.9983 | 0.6769 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | front | 995 | 21.4418 | 33.2978 | 3.7703 | [-61.1063, 68.6469] | 0.8798 | 0.5386 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | side | 1602 | 28.9091 | 44.5104 | -3.6965 | [-90.6625, 83.2696] | 0.7085 | 0.2781 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | back | 12 | 8.9825 | 11.1438 | 6.6942 | [-11.5443, 24.9326] | 1.0000 | 0.0248 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | front | 37 | 25.0830 | 38.7950 | -21.1781 | [-85.7656, 43.4094] | 0.5286 | 0.0882 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | side | 708 | 11.2701 | 18.3136 | -2.4706 | [-38.0622, 33.1210] | 0.6769 | 0.0017 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | back | 666 | 7.3756 | 11.2864 | -1.0878 | [-23.1227, 20.9471] | 0.9881 | 0.8551 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | front | 798 | 9.9295 | 16.3977 | -4.4767 | [-35.4147, 26.4612] | 0.9215 | 0.6149 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | side | 1350 | 9.5243 | 12.9786 | 3.8978 | [-20.3750, 28.1706] | 0.8829 | 0.8952 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:hip-knee-ankle | back | 106 | 9.3487 | 11.9076 | -2.6168 | [-25.4933, 20.2597] | 1.0000 | 0.9282 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:hip-knee-ankle | front | 482 | 9.8550 | 14.8137 | -3.6793 | [-31.8334, 24.4749] | 0.9959 | 0.8211 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:hip-knee-ankle | side | 1768 | 9.3019 | 15.1652 | 4.0762 | [-24.5618, 32.7142] | 0.8633 | 0.8668 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:shoulder-elbow-wrist | back | 592 | 17.0909 | 27.6929 | 13.5123 | [-33.9062, 60.9307] | 0.9966 | 0.7382 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:shoulder-elbow-wrist | front | 1000 | 17.5749 | 26.0445 | 7.9689 | [-40.6544, 56.5922] | 0.8842 | 0.7337 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:shoulder-elbow-wrist | side | 1772 | 20.7318 | 34.0194 | -1.1496 | [-67.8083, 65.5092] | 0.7837 | 0.5176 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:shoulder-hip-ankle | back | 12 | 13.0650 | 16.2978 | 5.3483 | [-26.1680, 36.8647] | 1.0000 | 0.1232 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:shoulder-hip-ankle | front | 37 | 25.1246 | 33.3534 | -21.3830 | [-72.2455, 29.4796] | 0.5286 | 0.1279 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:shoulder-hip-ankle | side | 728 | 8.3047 | 13.1487 | 0.6032 | [-25.1589, 26.3653] | 0.6960 | 0.2450 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:shoulder-hip-knee | back | 673 | 8.0601 | 12.4438 | -2.5119 | [-26.4174, 21.3936] | 0.9985 | 0.8479 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:shoulder-hip-knee | front | 795 | 10.8485 | 15.7451 | -6.8179 | [-34.6525, 21.0166] | 0.9180 | 0.6763 | false |
| yolov8s-pose@8.2.0+234314cd8baf | clean | angle:shoulder-hip-knee | side | 1399 | 9.4387 | 13.9540 | 1.9342 | [-25.1613, 29.0297] | 0.9150 | 0.8756 | false |

## Độ bền theo điều kiện

| model_id | protocol | condition | pck_torso@0.2 | pck_bbox@0.2 | nme_torso | detection_rate |
| --- | --- | --- | --- | --- | --- | --- |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | clean | 0.8226 | 0.8746 | 0.1560 | 0.9535 |
| blazepose-full@0.10.30+5134a3aad27a | gt_crop | clean | 0.7096 | 0.7983 | 0.1501 | 0.8414 |
| blazepose-heavy@0.10.30+64437af838a6 | full_frame | clean | 0.8461 | 0.8877 | 0.1506 | 0.9620 |
| blazepose-lite@0.10.30+59929e1d1ee9 | full_frame | clean | 0.7966 | 0.8661 | 0.1714 | 0.9616 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | clean | 0.7915 | 0.8539 | 0.3356 | 0.9836 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | gt_crop | clean | 0.8419 | 0.9299 | 0.1769 | 0.9937 |
| yolov8s-pose@8.2.0+234314cd8baf | full_frame | clean | 0.8577 | 0.9078 | 0.2044 | 0.9893 |

## Độ trễ suy luận

| model_id | condition | protocol | p50 | p95 | mean | n | warmup_excluded |
| --- | --- | --- | --- | --- | --- | --- | --- |
| blazepose-full@0.10.30+5134a3aad27a | clean | gt_crop | 26.6501 | 33.8811 | 25.8611 | 2380 | 10 |
| blazepose-full@0.10.30+5134a3aad27a | clean | full_frame | 15.5165 | 26.0554 | 17.0064 | 11977 | 10 |
| blazepose-heavy@0.10.30+64437af838a6 | clean | full_frame | 48.2586 | 62.7265 | 49.6177 | 11977 | 10 |
| blazepose-lite@0.10.30+59929e1d1ee9 | clean | full_frame | 10.9411 | 21.3571 | 12.1980 | 11977 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | gt_crop | 22.8642 | 39.6820 | 24.8881 | 2380 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | full_frame | 24.3676 | 34.3743 | 25.3039 | 11977 | 10 |
| yolov8s-pose@8.2.0+234314cd8baf | clean | full_frame | 54.6164 | 71.8283 | 57.7825 | 11977 | 10 |

## Biểu đồ

- `bland-altman-angle_hip-knee-ankle.png`
- `bland-altman-angle_shoulder-elbow-wrist.png`
- `bland-altman-angle_shoulder-hip-ankle.png`
- `bland-altman-angle_shoulder-hip-knee.png`
- `pck-curve.png`

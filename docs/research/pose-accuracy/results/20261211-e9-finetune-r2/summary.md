# Báo cáo đánh giá độ chính xác khớp

## Độ chính xác khớp (PCK / PDJ / NME)

| model_id | dataset | split | condition | protocol | detection_rate | pck_torso@0.05 | pck_torso@0.1 | pck_torso@0.2 | pck_bbox@0.2 | pck_fliptol@0.2 | pdj | nme_torso |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | coco_val2017 | val | clean | gt_crop | 0.4590 | 0.0344 | 0.1047 | 0.2217 | 0.3509 | 0.2295 | 0.1980 | 0.4691 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | penn_action | test | clean | full_frame | 0.9875 | 0.4856 | 0.7715 | 0.9309 | 0.9680 | 0.9356 | 0.7387 | 0.0928 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | coco_val2017 | val | clean | gt_crop | 0.9937 | 0.3110 | 0.6208 | 0.8419 | 0.9299 | 0.8469 | 0.7516 | 0.1769 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | clean | full_frame | 0.9836 | 0.3250 | 0.5835 | 0.7915 | 0.8539 | 0.8002 | 0.6350 | 0.3356 |

## Sai số góc theo phép đo

| model_id | condition | measurement | view | n | mae | rmse | bias | loa | coverage | r2 | insufficient |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:hip-knee-ankle | back | 105 | 11.8875 | 15.6995 | 0.7875 | [-30.0921, 31.6672] | 0.9906 | 0.8600 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:hip-knee-ankle | front | 468 | 9.7371 | 13.3178 | 2.9778 | [-22.4914, 28.4471] | 0.9669 | 0.7925 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:hip-knee-ankle | side | 1902 | 8.1515 | 11.0521 | -0.9078 | [-22.5024, 20.6869] | 0.9287 | 0.9115 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-elbow-wrist | back | 585 | 10.0481 | 13.3908 | -0.7899 | [-27.0127, 25.4328] | 0.9848 | 0.9168 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-elbow-wrist | front | 1095 | 11.5383 | 16.4691 | -2.2118 | [-34.2134, 29.7899] | 0.9682 | 0.8698 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-elbow-wrist | side | 2136 | 13.4807 | 19.5506 | -0.9798 | [-39.2598, 37.3002] | 0.9447 | 0.8279 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-ankle | back | 11 | 10.6291 | 14.3112 | 9.4364 | [-12.6815, 31.5542] | 0.9167 | 0.2005 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-ankle | front | 58 | 13.3095 | 20.2932 | 1.4467 | [-38.5732, 41.4667] | 0.8286 | 0.0261 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-ankle | side | 995 | 7.9884 | 14.1571 | 3.8378 | [-22.8845, 30.5601] | 0.9512 | 0.0297 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-knee | back | 671 | 7.4342 | 11.6670 | 3.0717 | [-19.0053, 25.1486] | 0.9955 | 0.8158 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-knee | front | 813 | 7.3601 | 10.4356 | 2.6167 | [-17.1959, 22.4292] | 0.9388 | 0.7453 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-knee | side | 1388 | 7.8382 | 10.1469 | 1.2503 | [-18.4932, 20.9938] | 0.9078 | 0.9322 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | back | 106 | 11.0073 | 16.7719 | 2.4227 | [-30.2600, 35.1054] | 1.0000 | 0.8557 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | front | 474 | 12.7543 | 18.1189 | 6.0883 | [-27.3952, 39.5717] | 0.9793 | 0.6576 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | side | 1817 | 11.4238 | 17.1021 | 6.0267 | [-25.3517, 37.4051] | 0.8872 | 0.8283 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | back | 593 | 20.3819 | 30.9388 | 14.9814 | [-38.1198, 68.0827] | 0.9983 | 0.6769 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | front | 995 | 21.4417 | 33.2978 | 3.7703 | [-61.1063, 68.6469] | 0.8798 | 0.5386 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | side | 1602 | 28.9091 | 44.5103 | -3.6965 | [-90.6626, 83.2695] | 0.7085 | 0.2781 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | back | 12 | 8.9825 | 11.1438 | 6.6942 | [-11.5443, 24.9326] | 1.0000 | 0.0248 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | front | 37 | 25.0830 | 38.7950 | -21.1781 | [-85.7656, 43.4094] | 0.5286 | 0.0882 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | side | 708 | 11.2702 | 18.3136 | -2.4706 | [-38.0623, 33.1211] | 0.6769 | 0.0017 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | back | 666 | 7.3756 | 11.2864 | -1.0878 | [-23.1227, 20.9471] | 0.9881 | 0.8551 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | front | 798 | 9.9295 | 16.3977 | -4.4767 | [-35.4147, 26.4612] | 0.9215 | 0.6149 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | side | 1350 | 9.5243 | 12.9786 | 3.8978 | [-20.3750, 28.1706] | 0.8829 | 0.8952 | false |

## Độ bền theo điều kiện

| model_id | protocol | condition | pck_torso@0.2 | pck_bbox@0.2 | nme_torso | detection_rate |
| --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | full_frame | clean | 0.9309 | 0.9680 | 0.0928 | 0.9875 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | gt_crop | clean | 0.2217 | 0.3509 | 0.4691 | 0.4590 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | clean | 0.7915 | 0.8539 | 0.3356 | 0.9836 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | gt_crop | clean | 0.8419 | 0.9299 | 0.1769 | 0.9937 |

## Độ trễ suy luận

| model_id | condition | protocol | p50 | p95 | mean | n | warmup_excluded |
| --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | gt_crop | 12.7139 | 19.1816 | 13.6098 | 2380 | 10 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | full_frame | 12.5973 | 17.9343 | 13.2914 | 11977 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | gt_crop | 13.1685 | 19.3355 | 14.2325 | 2380 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | full_frame | 12.5570 | 17.8808 | 13.2456 | 11977 | 10 |

## Biểu đồ

- `bland-altman-angle_hip-knee-ankle.png`
- `bland-altman-angle_shoulder-elbow-wrist.png`
- `bland-altman-angle_shoulder-hip-ankle.png`
- `bland-altman-angle_shoulder-hip-knee.png`
- `pck-curve.png`

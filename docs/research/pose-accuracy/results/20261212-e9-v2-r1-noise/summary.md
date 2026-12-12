# Báo cáo đánh giá độ chính xác khớp

## Độ chính xác khớp (PCK / PDJ / NME)

| model_id | dataset | split | condition | protocol | detection_rate | pck_torso@0.05 | pck_torso@0.1 | pck_torso@0.2 | pck_bbox@0.2 | pck_fliptol@0.2 | pdj | nme_torso |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | camera_shake | full_frame | 0.9953 | 0.2868 | 0.5021 | 0.8063 | 0.9623 | 0.8098 | 0.6669 | 0.1848 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | clean | full_frame | 0.9938 | 0.5246 | 0.8006 | 0.9342 | 0.9626 | 0.9396 | 0.7605 | 0.1400 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | combined_gym | full_frame | 0.7657 | 0.1403 | 0.2851 | 0.5092 | 0.6531 | 0.5165 | 0.4284 | 0.4214 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | downscale_0.25 | full_frame | 0.9861 | 0.4795 | 0.7562 | 0.9124 | 0.9539 | 0.9214 | 0.7511 | 0.1220 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | downscale_0.5 | full_frame | 0.9912 | 0.5130 | 0.7920 | 0.9324 | 0.9631 | 0.9381 | 0.7657 | 0.1150 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | jpeg_q10 | full_frame | 0.9713 | 0.4486 | 0.7178 | 0.8802 | 0.9309 | 0.8943 | 0.7113 | 0.1456 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | low_light | full_frame | 0.9832 | 0.4112 | 0.6810 | 0.8552 | 0.9153 | 0.8758 | 0.6899 | 0.1716 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | motion_blur | full_frame | 0.9736 | 0.4221 | 0.6945 | 0.8767 | 0.9313 | 0.8874 | 0.7205 | 0.1436 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | occlusion | full_frame | 0.9297 | 0.4544 | 0.7065 | 0.8386 | 0.8726 | 0.8421 | 0.6851 | 0.1882 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | camera_shake | full_frame | 0.9840 | 0.1946 | 0.3896 | 0.6705 | 0.8508 | 0.6772 | 0.5425 | 0.3780 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | clean | full_frame | 0.9838 | 0.3296 | 0.5896 | 0.7956 | 0.8585 | 0.8052 | 0.6378 | 0.3304 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | combined_gym | full_frame | 0.6215 | 0.0302 | 0.0799 | 0.1829 | 0.3041 | 0.1890 | 0.1793 | 1.1740 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | downscale_0.25 | full_frame | 0.9542 | 0.2318 | 0.4427 | 0.6514 | 0.7471 | 0.6696 | 0.5328 | 0.4799 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | downscale_0.5 | full_frame | 0.9840 | 0.3055 | 0.5549 | 0.7686 | 0.8374 | 0.7799 | 0.6214 | 0.3467 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | jpeg_q10 | full_frame | 0.6166 | 0.1018 | 0.2195 | 0.3446 | 0.4115 | 0.3573 | 0.2804 | 0.6377 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | low_light | full_frame | 0.7140 | 0.0719 | 0.1746 | 0.3162 | 0.4218 | 0.3419 | 0.2675 | 0.7484 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | motion_blur | full_frame | 0.8912 | 0.1493 | 0.3142 | 0.5039 | 0.6289 | 0.5230 | 0.4178 | 0.6228 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | occlusion | full_frame | 0.9675 | 0.2470 | 0.4581 | 0.6387 | 0.7121 | 0.6458 | 0.5497 | 0.6100 |

## Sai số góc theo phép đo

| model_id | condition | measurement | view | n | mae | rmse | bias | loa | coverage | r2 | insufficient |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:hip-knee-ankle | back | 53 | 11.8513 | 15.3871 | -3.7366 | [-33.2725, 25.7993] | 1.0000 | 0.8741 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:hip-knee-ankle | front | 241 | 9.8664 | 13.9339 | 3.2081 | [-23.4241, 29.8402] | 0.9757 | 0.7781 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:hip-knee-ankle | side | 992 | 8.0138 | 11.4454 | -2.4557 | [-24.3772, 19.4658] | 0.9511 | 0.9101 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:shoulder-elbow-wrist | back | 303 | 14.4373 | 28.4321 | 6.3930 | [-47.9968, 60.7828] | 0.9870 | 0.6745 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:shoulder-elbow-wrist | front | 576 | 11.6832 | 18.3298 | -1.2845 | [-37.1538, 34.5848] | 0.9813 | 0.8454 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:shoulder-elbow-wrist | side | 1112 | 11.4833 | 17.0774 | -0.6123 | [-34.0775, 32.8528] | 0.9545 | 0.8690 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:shoulder-hip-ankle | back | 4 | 20.2925 | 22.4707 | 8.5575 | [-38.4662, 55.5812] | 0.6667 | 0.0790 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:shoulder-hip-ankle | front | 33 | 15.8615 | 22.2943 | -4.8415 | [-48.1568, 38.4737] | 0.9167 | 0.0462 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:shoulder-hip-ankle | side | 514 | 6.5875 | 9.4993 | 2.8937 | [-14.8574, 20.6447] | 0.9449 | 0.1613 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:shoulder-hip-knee | back | 344 | 7.0699 | 9.7405 | -0.1861 | [-19.3018, 18.9296] | 1.0000 | 0.8702 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:shoulder-hip-knee | front | 412 | 7.3170 | 10.3803 | 3.1382 | [-16.2788, 22.5551] | 0.9300 | 0.7255 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | angle:shoulder-hip-knee | side | 713 | 8.2664 | 11.0559 | 0.4141 | [-21.2554, 22.0836] | 0.9176 | 0.9166 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:hip-knee-ankle | back | 53 | 12.2928 | 16.4676 | -1.9411 | [-34.2994, 30.4171] | 1.0000 | 0.8450 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:hip-knee-ankle | front | 239 | 9.2394 | 13.3904 | 3.6364 | [-21.6754, 28.9483] | 0.9676 | 0.7821 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:hip-knee-ankle | side | 992 | 7.9762 | 11.5404 | -2.2880 | [-24.4695, 19.8934] | 0.9511 | 0.9080 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-elbow-wrist | back | 302 | 14.3589 | 27.7351 | 6.0730 | [-47.0567, 59.2028] | 0.9837 | 0.6849 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-elbow-wrist | front | 576 | 10.7703 | 15.2732 | -0.5731 | [-30.5135, 29.3672] | 0.9813 | 0.8907 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-elbow-wrist | side | 1116 | 11.3716 | 16.4676 | -0.7453 | [-33.0032, 31.5127] | 0.9579 | 0.8770 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-ankle | back | 4 | 18.8550 | 22.2490 | 18.8550 | [-7.8765, 45.5865] | 0.6667 | 0.2028 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-ankle | front | 32 | 15.0200 | 23.8873 | -5.9375 | [-52.0129, 40.1379] | 0.8889 | 0.0612 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-ankle | side | 512 | 6.6013 | 9.0250 | 3.2517 | [-13.2653, 19.7688] | 0.9412 | 0.1260 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-knee | back | 343 | 7.0604 | 10.0998 | -0.1728 | [-19.9944, 19.6488] | 0.9971 | 0.8549 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-knee | front | 405 | 7.4179 | 10.3587 | 3.3514 | [-15.8835, 22.5862] | 0.9142 | 0.7221 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-knee | side | 714 | 8.2036 | 10.3727 | 0.5932 | [-19.7183, 20.9046] | 0.9189 | 0.9262 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:hip-knee-ankle | back | 50 | 13.5896 | 20.9168 | 1.0488 | [-40.3122, 42.4098] | 0.9434 | 0.7740 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:hip-knee-ankle | front | 186 | 9.7687 | 14.2565 | -0.7305 | [-28.7119, 27.2509] | 0.7530 | 0.7618 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:hip-knee-ankle | side | 679 | 12.0939 | 19.4601 | 2.5280 | [-35.3184, 40.3744] | 0.6510 | 0.7454 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:shoulder-elbow-wrist | back | 259 | 17.7892 | 32.6327 | 9.8807 | [-51.1951, 70.9565] | 0.8436 | 0.5795 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:shoulder-elbow-wrist | front | 352 | 16.8952 | 27.9651 | 6.5361 | [-46.8334, 59.9055] | 0.5997 | 0.6720 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:shoulder-elbow-wrist | side | 627 | 21.6247 | 33.1722 | -1.6294 | [-66.6202, 63.3614] | 0.5382 | 0.5290 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:shoulder-hip-ankle | back | 0 | - | - | - | - | 0.0000 | - | true |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:shoulder-hip-ankle | front | 5 | 11.7760 | 12.7319 | -3.2360 | [-30.2197, 23.7477] | 0.1389 | 0.0629 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:shoulder-hip-ankle | side | 165 | 9.3004 | 17.2638 | 0.6401 | [-33.2766, 34.5568] | 0.3033 | 0.0001 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:shoulder-hip-knee | back | 310 | 8.4998 | 13.3358 | -0.5291 | [-26.6890, 25.6307] | 0.9012 | 0.7592 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:shoulder-hip-knee | front | 341 | 7.2721 | 10.7304 | -1.2145 | [-22.1416, 19.7125] | 0.7698 | 0.7513 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | angle:shoulder-hip-knee | side | 501 | 11.1213 | 15.9300 | 3.6455 | [-26.7790, 34.0701] | 0.6448 | 0.8285 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:hip-knee-ankle | back | 53 | 11.1313 | 15.4007 | -1.0264 | [-31.4328, 29.3800] | 1.0000 | 0.8722 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:hip-knee-ankle | front | 237 | 11.3523 | 15.7613 | 6.6764 | [-21.3665, 34.7193] | 0.9595 | 0.7462 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:hip-knee-ankle | side | 972 | 8.2483 | 12.0312 | -2.0592 | [-25.3043, 21.1858] | 0.9319 | 0.9008 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:shoulder-elbow-wrist | back | 302 | 18.1594 | 34.7953 | 6.9775 | [-59.9468, 73.9018] | 0.9837 | 0.5304 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:shoulder-elbow-wrist | front | 574 | 12.4669 | 18.1766 | 2.1422 | [-33.2665, 37.5509] | 0.9779 | 0.8507 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:shoulder-elbow-wrist | side | 1092 | 12.8185 | 18.6193 | 0.8562 | [-35.6158, 37.3282] | 0.9373 | 0.8411 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:shoulder-hip-ankle | back | 4 | 12.5900 | 14.8537 | 2.3200 | [-30.8844, 35.5244] | 0.6667 | 0.0344 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:shoulder-hip-ankle | front | 32 | 19.6350 | 29.1542 | -11.3150 | [-64.8208, 42.1908] | 0.8889 | 0.0060 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:shoulder-hip-ankle | side | 516 | 7.2428 | 11.3076 | 3.6575 | [-17.3343, 24.6494] | 0.9485 | 0.0524 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:shoulder-hip-knee | back | 344 | 7.6104 | 11.3540 | 0.7350 | [-21.5045, 22.9744] | 1.0000 | 0.8169 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:shoulder-hip-knee | front | 410 | 7.5755 | 10.9516 | 3.6437 | [-16.6234, 23.9108] | 0.9255 | 0.7080 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | angle:shoulder-hip-knee | side | 682 | 8.8739 | 12.0307 | 0.4474 | [-23.1337, 24.0285] | 0.8777 | 0.9026 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:hip-knee-ankle | back | 53 | 11.0877 | 15.5418 | -1.3972 | [-32.0260, 29.2317] | 1.0000 | 0.8620 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:hip-knee-ankle | front | 239 | 9.9409 | 14.0851 | 4.5812 | [-21.5795, 30.7418] | 0.9676 | 0.7804 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:hip-knee-ankle | side | 987 | 7.9078 | 11.4257 | -2.0062 | [-24.0638, 20.0514] | 0.9463 | 0.9100 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:shoulder-elbow-wrist | back | 302 | 16.2750 | 31.6411 | 6.9674 | [-53.6274, 67.5621] | 0.9837 | 0.6045 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:shoulder-elbow-wrist | front | 577 | 11.5531 | 16.9331 | 0.5898 | [-32.6078, 33.7874] | 0.9830 | 0.8684 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:shoulder-elbow-wrist | side | 1114 | 11.9376 | 16.9332 | -0.2616 | [-33.4617, 32.9385] | 0.9562 | 0.8682 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:shoulder-hip-ankle | back | 4 | 11.5800 | 13.1995 | 2.4350 | [-26.9256, 31.7956] | 0.6667 | 0.2063 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:shoulder-hip-ankle | front | 33 | 15.7142 | 24.3748 | -5.8342 | [-52.9393, 41.2708] | 0.9167 | 0.0402 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:shoulder-hip-ankle | side | 517 | 7.0565 | 10.1571 | 3.2308 | [-15.6616, 22.1231] | 0.9504 | 0.1620 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:shoulder-hip-knee | back | 344 | 7.1615 | 10.4922 | 0.3387 | [-20.2452, 20.9227] | 1.0000 | 0.8417 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:shoulder-hip-knee | front | 409 | 7.2728 | 10.1990 | 3.6373 | [-15.0610, 22.3357] | 0.9233 | 0.7397 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | angle:shoulder-hip-knee | side | 711 | 8.5565 | 11.3608 | 0.2757 | [-22.0006, 22.5519] | 0.9151 | 0.9118 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:hip-knee-ankle | back | 53 | 12.2468 | 15.9811 | -2.8223 | [-33.9480, 28.3035] | 1.0000 | 0.8677 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:hip-knee-ankle | front | 238 | 9.5051 | 13.2676 | 3.6323 | [-21.4315, 28.6960] | 0.9636 | 0.8044 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:hip-knee-ankle | side | 944 | 10.6282 | 15.9939 | -0.6620 | [-31.9998, 30.6758] | 0.9051 | 0.8233 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:shoulder-elbow-wrist | back | 303 | 18.4611 | 33.7153 | 4.4327 | [-61.1842, 70.0495] | 0.9870 | 0.5463 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:shoulder-elbow-wrist | front | 556 | 14.0765 | 21.6300 | 2.7830 | [-39.2973, 44.8634] | 0.9472 | 0.7884 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:shoulder-elbow-wrist | side | 1072 | 15.5467 | 22.0267 | 4.3619 | [-37.9752, 46.6989] | 0.9202 | 0.7907 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:shoulder-hip-ankle | back | 3 | 8.8200 | 8.8520 | 8.8200 | [7.0158, 10.6242] | 0.5000 | 0.9957 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:shoulder-hip-ankle | front | 19 | 20.9463 | 29.8392 | -14.7253 | [-66.9865, 37.5360] | 0.5278 | 0.0566 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:shoulder-hip-ankle | side | 488 | 7.2148 | 10.4870 | 3.1630 | [-16.4544, 22.7803] | 0.8971 | 0.0595 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:shoulder-hip-knee | back | 342 | 8.0490 | 11.8972 | 0.5425 | [-22.7859, 23.8708] | 0.9942 | 0.8116 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:shoulder-hip-knee | front | 415 | 7.7314 | 11.3158 | 2.5320 | [-19.1108, 24.1748] | 0.9368 | 0.6715 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | angle:shoulder-hip-knee | side | 693 | 10.2092 | 14.3006 | 0.7029 | [-27.3126, 28.7184] | 0.8919 | 0.8646 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:hip-knee-ankle | back | 53 | 11.2815 | 14.6844 | 1.5083 | [-27.3949, 30.4115] | 1.0000 | 0.8884 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:hip-knee-ankle | front | 241 | 10.1081 | 14.0475 | 4.6051 | [-21.4606, 30.6707] | 0.9757 | 0.7724 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:hip-knee-ankle | side | 940 | 11.7301 | 17.8568 | -0.4790 | [-35.4844, 34.5264] | 0.9012 | 0.7821 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:shoulder-elbow-wrist | back | 304 | 19.2768 | 34.6831 | 6.2736 | [-60.6942, 73.2414] | 0.9902 | 0.5299 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:shoulder-elbow-wrist | front | 551 | 16.4985 | 26.2262 | 3.6871 | [-47.2521, 54.6262] | 0.9387 | 0.6953 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:shoulder-elbow-wrist | side | 1022 | 17.2931 | 26.4941 | 2.6961 | [-48.9881, 54.3802] | 0.8773 | 0.6918 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:shoulder-hip-ankle | back | 6 | 26.6467 | 30.6446 | -4.7833 | [-69.7730, 60.2064] | 1.0000 | 0.0276 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:shoulder-hip-ankle | front | 30 | 14.4393 | 20.0596 | -6.1920 | [-44.2281, 31.8441] | 0.8333 | 0.0225 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:shoulder-hip-ankle | side | 485 | 7.6725 | 13.2817 | 3.1075 | [-22.2283, 28.4433] | 0.8915 | 0.0333 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:shoulder-hip-knee | back | 343 | 7.8281 | 11.2126 | 0.4674 | [-21.5223, 22.4571] | 0.9971 | 0.8070 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:shoulder-hip-knee | front | 411 | 7.9355 | 12.5395 | 1.6744 | [-22.7127, 26.0614] | 0.9278 | 0.6394 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | angle:shoulder-hip-knee | side | 667 | 11.1225 | 16.7149 | 0.4710 | [-32.3018, 33.2438] | 0.8584 | 0.8171 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:hip-knee-ankle | back | 53 | 11.1915 | 14.9161 | -3.8742 | [-32.3767, 24.6283] | 1.0000 | 0.8829 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:hip-knee-ankle | front | 240 | 9.7239 | 13.9918 | 2.8015 | [-24.1232, 29.7262] | 0.9717 | 0.7625 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:hip-knee-ankle | side | 939 | 10.0060 | 15.2279 | -3.8539 | [-32.7442, 25.0365] | 0.9003 | 0.8470 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:shoulder-elbow-wrist | back | 299 | 20.8210 | 35.5475 | 11.4713 | [-54.5849, 77.5274] | 0.9739 | 0.5097 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:shoulder-elbow-wrist | front | 551 | 15.5201 | 23.5873 | 0.8024 | [-45.4440, 47.0488] | 0.9387 | 0.7481 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:shoulder-elbow-wrist | side | 1066 | 14.4812 | 21.1494 | 1.1523 | [-40.2584, 42.5630] | 0.9150 | 0.7929 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:shoulder-hip-ankle | back | 6 | 10.3300 | 13.4408 | -0.4067 | [-29.2519, 28.4386] | 1.0000 | 0.3836 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:shoulder-hip-ankle | front | 32 | 25.9325 | 41.5691 | -17.9531 | [-92.6140, 56.7078] | 0.8889 | 0.0000 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:shoulder-hip-ankle | side | 493 | 6.9214 | 9.5267 | 3.8709 | [-13.2079, 20.9497] | 0.9062 | 0.1011 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:shoulder-hip-knee | back | 341 | 7.3655 | 10.5441 | 0.2570 | [-20.4337, 20.9477] | 0.9913 | 0.8441 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:shoulder-hip-knee | front | 401 | 7.1372 | 10.2009 | 2.3702 | [-17.1006, 21.8410] | 0.9052 | 0.7463 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | angle:shoulder-hip-knee | side | 665 | 9.5123 | 12.6604 | -0.6045 | [-25.4091, 24.2002] | 0.8559 | 0.8950 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:hip-knee-ankle | back | 52 | 10.8385 | 14.9715 | -5.5392 | [-33.0671, 21.9886] | 0.9811 | 0.8937 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:hip-knee-ankle | front | 217 | 8.6187 | 11.9645 | 1.4487 | [-21.8831, 24.7804] | 0.8785 | 0.8301 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:hip-knee-ankle | side | 958 | 8.1714 | 12.4781 | -0.9648 | [-25.3614, 23.4319] | 0.9185 | 0.8894 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:shoulder-elbow-wrist | back | 295 | 15.1392 | 29.6297 | 7.9192 | [-48.1375, 63.9758] | 0.9609 | 0.6462 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:shoulder-elbow-wrist | front | 490 | 9.8547 | 13.8949 | -0.1151 | [-27.3760, 27.1458] | 0.8348 | 0.9086 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:shoulder-elbow-wrist | side | 936 | 14.5119 | 22.1548 | -1.9755 | [-45.2491, 41.2981] | 0.8034 | 0.7738 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:shoulder-hip-ankle | back | 1 | - | - | - | - | 0.1667 | - | true |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:shoulder-hip-ankle | front | 16 | 17.9644 | 33.7332 | -3.3756 | [-71.3184, 64.5671] | 0.4444 | 0.0263 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:shoulder-hip-ankle | side | 292 | 8.1268 | 12.6824 | 2.2833 | [-22.2100, 26.7765] | 0.5368 | 0.0089 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:shoulder-hip-knee | back | 338 | 6.7534 | 10.0175 | -0.0740 | [-19.7368, 19.5888] | 0.9826 | 0.8580 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:shoulder-hip-knee | front | 400 | 6.7795 | 9.3511 | 1.8061 | [-16.1996, 19.8118] | 0.9029 | 0.7861 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | angle:shoulder-hip-knee | side | 694 | 8.9024 | 11.6886 | 1.8157 | [-20.8322, 24.4637] | 0.8932 | 0.9079 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:hip-knee-ankle | back | 53 | 9.2351 | 15.8963 | 2.5619 | [-28.4818, 33.6056] | 1.0000 | 0.8669 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:hip-knee-ankle | front | 243 | 12.4551 | 17.3582 | 5.5956 | [-26.6766, 37.8679] | 0.9838 | 0.7021 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:hip-knee-ankle | side | 917 | 10.3626 | 14.5002 | 5.0875 | [-21.5407, 31.7157] | 0.8792 | 0.8762 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-elbow-wrist | back | 306 | 19.7604 | 30.3547 | 14.0173 | [-38.8409, 66.8755] | 0.9967 | 0.6857 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-elbow-wrist | front | 520 | 21.0811 | 32.2740 | 4.0221 | [-58.8021, 66.8464] | 0.8859 | 0.5724 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-elbow-wrist | side | 814 | 28.3388 | 42.6627 | -3.8935 | [-87.2146, 79.4276] | 0.6987 | 0.3103 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-ankle | back | 6 | 8.6933 | 11.5066 | 8.2867 | [-8.8540, 25.4273] | 1.0000 | 0.0814 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-ankle | front | 20 | 16.2710 | 22.8446 | -12.8350 | [-50.8377, 25.1677] | 0.5556 | 0.1970 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-ankle | side | 362 | 10.5167 | 16.7086 | -3.3219 | [-35.4614, 28.8175] | 0.6654 | 0.0190 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-knee | back | 341 | 7.1052 | 10.2797 | -1.5258 | [-21.4801, 18.4285] | 0.9913 | 0.8779 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-knee | front | 408 | 10.1688 | 16.9713 | -4.6569 | [-36.6832, 27.3695] | 0.9210 | 0.6274 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-knee | side | 683 | 9.3030 | 12.7998 | 4.1148 | [-19.6584, 27.8881] | 0.8790 | 0.9011 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | back | 53 | 10.9253 | 16.1067 | 3.4857 | [-27.6303, 34.6017] | 1.0000 | 0.8681 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | front | 242 | 12.3188 | 17.7172 | 5.6094 | [-27.3982, 38.6169] | 0.9798 | 0.6758 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | side | 925 | 10.4937 | 14.4275 | 5.0356 | [-21.4783, 31.5494] | 0.8869 | 0.8762 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | back | 307 | 19.5240 | 29.6057 | 13.5456 | [-38.1360, 65.2272] | 1.0000 | 0.6984 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | front | 515 | 21.9928 | 34.5198 | 2.9610 | [-64.5139, 70.4359] | 0.8773 | 0.5150 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | side | 840 | 29.3190 | 45.2691 | -4.8271 | [-93.1013, 83.4471] | 0.7210 | 0.2760 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | back | 6 | 9.1900 | 11.1572 | 7.2533 | [-10.9490, 25.4557] | 1.0000 | 0.0083 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | front | 19 | 22.9979 | 37.1964 | -20.7032 | [-82.9315, 41.5251] | 0.5278 | 0.1228 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | side | 367 | 11.0683 | 17.5720 | -2.3154 | [-36.5028, 31.8719] | 0.6746 | 0.0061 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | back | 339 | 7.4629 | 11.6723 | -0.8847 | [-23.7304, 21.9610] | 0.9855 | 0.8313 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | front | 407 | 10.0014 | 16.6380 | -4.9483 | [-36.1214, 26.2248] | 0.9187 | 0.6141 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | side | 692 | 9.4899 | 12.9508 | 3.7340 | [-20.5892, 28.0573] | 0.8906 | 0.8962 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:hip-knee-ankle | back | 21 | 15.6724 | 22.3551 | 10.7343 | [-28.6490, 50.1176] | 0.3962 | 0.8201 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:hip-knee-ankle | front | 117 | 16.0942 | 24.6636 | -0.7684 | [-49.2934, 47.7567] | 0.4737 | 0.4108 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:hip-knee-ankle | side | 257 | 27.8460 | 39.3757 | 20.3121 | [-45.9322, 86.5563] | 0.2464 | 0.3472 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-elbow-wrist | back | 131 | 45.1769 | 63.3324 | 9.5535 | [-113.6285, 132.7356] | 0.4267 | 0.0487 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-elbow-wrist | front | 188 | 45.9547 | 62.5354 | 4.8964 | [-117.6230, 127.4158] | 0.3203 | 0.0720 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-elbow-wrist | side | 179 | 51.2238 | 65.4234 | -8.2261 | [-135.7951, 119.3428] | 0.1536 | 0.0070 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-ankle | back | 4 | 10.1250 | 12.1049 | 8.0300 | [-12.4702, 28.5302] | 0.6667 | 0.1725 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-ankle | front | 2 | - | - | - | - | 0.0556 | - | true |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-ankle | side | 49 | 15.3524 | 27.9221 | -10.9043 | [-61.8080, 39.9994] | 0.0901 | 0.0239 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-knee | back | 163 | 9.6000 | 14.9967 | -0.7934 | [-30.2362, 28.6494] | 0.4738 | 0.6962 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-knee | front | 241 | 13.0507 | 21.3441 | -4.8798 | [-45.6910, 35.9315] | 0.5440 | 0.3679 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-knee | side | 221 | 23.9958 | 34.2050 | 17.2700 | [-40.7304, 75.2704] | 0.2844 | 0.3612 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:hip-knee-ankle | back | 53 | 9.7230 | 12.6756 | 5.0313 | [-17.9900, 28.0526] | 1.0000 | 0.9274 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:hip-knee-ankle | front | 237 | 15.5703 | 23.5013 | 8.4807 | [-34.5691, 51.5304] | 0.9595 | 0.4086 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:hip-knee-ankle | side | 831 | 15.3108 | 22.2947 | 11.3379 | [-26.3097, 48.9856] | 0.7967 | 0.7595 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-elbow-wrist | back | 299 | 26.6954 | 39.9423 | 13.4796 | [-60.3380, 87.2972] | 0.9739 | 0.4540 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-elbow-wrist | front | 491 | 31.6975 | 47.5841 | 5.0413 | [-87.7932, 97.8759] | 0.8365 | 0.2310 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-elbow-wrist | side | 640 | 31.3663 | 46.0995 | 2.5087 | [-87.7830, 92.8004] | 0.5494 | 0.2165 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-ankle | back | 6 | 19.0900 | 21.4261 | 11.3167 | [-27.7464, 50.3798] | 1.0000 | 0.7779 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-ankle | front | 15 | 21.7913 | 28.6514 | -17.7287 | [-63.3923, 27.9349] | 0.4167 | 0.3144 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-ankle | side | 288 | 15.2474 | 25.6386 | -8.3993 | [-55.9604, 39.1617] | 0.5294 | 0.0203 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-knee | back | 338 | 6.7881 | 10.1454 | 0.1030 | [-19.8105, 20.0165] | 0.9826 | 0.8602 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-knee | front | 398 | 11.2764 | 19.0393 | -1.8771 | [-39.0590, 35.3049] | 0.8984 | 0.3937 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-knee | side | 619 | 12.0727 | 16.9056 | 8.1151 | [-20.9762, 37.2065] | 0.7967 | 0.8485 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:hip-knee-ankle | back | 53 | 10.3106 | 16.5798 | 4.9166 | [-26.4152, 36.2484] | 1.0000 | 0.8620 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:hip-knee-ankle | front | 239 | 13.1555 | 18.8031 | 6.7876 | [-27.6538, 41.2289] | 0.9676 | 0.6148 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:hip-knee-ankle | side | 883 | 11.0417 | 15.1442 | 6.0058 | [-21.2584, 33.2699] | 0.8466 | 0.8693 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-elbow-wrist | back | 306 | 21.6443 | 33.7696 | 13.9213 | [-46.4800, 74.3226] | 0.9967 | 0.6067 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-elbow-wrist | front | 527 | 23.6292 | 35.6561 | 2.9553 | [-66.7564, 72.6670] | 0.8978 | 0.4921 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-elbow-wrist | side | 794 | 30.1688 | 45.7365 | -2.7798 | [-92.3141, 86.7544] | 0.6815 | 0.2436 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-ankle | back | 6 | 11.6700 | 14.3131 | 11.6700 | [-6.1229, 29.4629] | 1.0000 | 0.1384 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-ankle | front | 19 | 22.9411 | 32.3967 | -18.2968 | [-72.1338, 35.5401] | 0.5278 | 0.1466 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-ankle | side | 354 | 10.6448 | 16.6191 | -3.4980 | [-35.3868, 28.3908] | 0.6507 | 0.0430 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-knee | back | 340 | 7.2069 | 11.1028 | -0.1846 | [-21.9751, 21.6058] | 0.9884 | 0.8365 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-knee | front | 407 | 10.1108 | 16.9450 | -3.9735 | [-36.2995, 28.3525] | 0.9187 | 0.5877 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-knee | side | 667 | 10.0517 | 13.8059 | 5.0589 | [-20.1376, 30.2553] | 0.8584 | 0.8873 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:hip-knee-ankle | back | 32 | 28.0984 | 37.2077 | 23.4797 | [-33.9986, 80.9580] | 0.6038 | 0.4749 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:hip-knee-ankle | front | 181 | 20.8401 | 34.0053 | 3.3713 | [-63.1348, 69.8774] | 0.7328 | 0.1796 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:hip-knee-ankle | side | 442 | 35.2671 | 47.0707 | 33.9234 | [-30.1080, 97.9549] | 0.4238 | 0.2571 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-elbow-wrist | back | 145 | 36.1934 | 52.6117 | 24.0139 | [-68.0548, 116.0825] | 0.4723 | 0.2538 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-elbow-wrist | front | 255 | 35.8235 | 51.4885 | 6.0063 | [-94.4194, 106.4319] | 0.4344 | 0.2100 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-elbow-wrist | side | 312 | 44.9561 | 58.9765 | 5.9671 | [-109.2184, 121.1525] | 0.2678 | 0.0358 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-ankle | back | 5 | 15.5580 | 16.0979 | 15.5580 | [6.4990, 24.6170] | 0.8333 | 0.6386 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-ankle | front | 2 | - | - | - | - | 0.0556 | - | true |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-ankle | side | 104 | 12.4251 | 22.5137 | -5.6418 | [-48.5675, 37.2838] | 0.1912 | 0.0201 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-knee | back | 168 | 9.5510 | 16.6107 | 4.8374 | [-26.4016, 36.0764] | 0.4884 | 0.5916 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-knee | front | 265 | 15.1217 | 28.3341 | -6.2339 | [-60.5105, 48.0427] | 0.5982 | 0.2706 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-knee | side | 323 | 24.1015 | 35.3924 | 21.4712 | [-33.7600, 76.7025] | 0.4157 | 0.4182 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:hip-knee-ankle | back | 24 | 15.9229 | 22.1102 | 8.3588 | [-32.6240, 49.3415] | 0.4528 | 0.7557 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:hip-knee-ankle | front | 184 | 16.5874 | 23.6131 | 9.3640 | [-33.2388, 51.9668] | 0.7449 | 0.3480 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:hip-knee-ankle | side | 315 | 29.5759 | 43.4395 | 18.0577 | [-59.5019, 95.6172] | 0.3020 | 0.2709 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-elbow-wrist | back | 188 | 55.7751 | 71.8259 | 5.6422 | [-135.0762, 146.3607] | 0.6124 | 0.0020 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-elbow-wrist | front | 325 | 47.5195 | 63.5463 | -5.4901 | [-129.7664, 118.7863] | 0.5537 | 0.0455 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-elbow-wrist | side | 324 | 57.0005 | 71.4265 | -16.2604 | [-152.7913, 120.2705] | 0.2781 | 0.0001 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-ankle | back | 4 | 9.9150 | 12.1946 | 8.1700 | [-12.3193, 28.6593] | 0.6667 | 0.6473 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-ankle | front | 4 | 19.9725 | 23.2312 | -19.9725 | [-46.8265, 6.8815] | 0.1111 | 0.9434 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-ankle | side | 120 | 17.4875 | 30.2378 | -9.9687 | [-66.1561, 46.2188] | 0.2206 | 0.0016 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-knee | back | 214 | 10.2050 | 18.1076 | -0.2545 | [-35.8252, 35.3162] | 0.6221 | 0.5658 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-knee | front | 307 | 10.8432 | 18.4468 | -2.1221 | [-38.0965, 33.8524] | 0.6930 | 0.4126 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-knee | side | 261 | 25.0228 | 39.1688 | 7.7294 | [-67.6764, 83.1352] | 0.3359 | 0.2359 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:hip-knee-ankle | back | 51 | 12.2384 | 19.8652 | 1.0812 | [-38.1838, 40.3461] | 0.9623 | 0.7939 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:hip-knee-ankle | front | 211 | 14.8923 | 21.8773 | 7.3607 | [-33.1150, 47.8364] | 0.8543 | 0.4153 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:hip-knee-ankle | side | 685 | 15.8627 | 24.0097 | 9.7207 | [-33.3404, 52.7818] | 0.6568 | 0.7053 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-elbow-wrist | back | 267 | 49.2740 | 64.5849 | 8.4559 | [-117.2766, 134.1883] | 0.8697 | 0.0173 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-elbow-wrist | front | 431 | 45.5454 | 61.1031 | -8.6610 | [-127.3516, 110.0296] | 0.7342 | 0.0543 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-elbow-wrist | side | 527 | 41.8392 | 57.0863 | -2.5191 | [-114.4055, 109.3674] | 0.4524 | 0.0425 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-ankle | back | 6 | 14.9700 | 18.0039 | 7.5567 | [-27.5293, 42.6426] | 1.0000 | 0.7013 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-ankle | front | 11 | 39.1309 | 44.6474 | -34.5909 | [-92.6196, 23.4378] | 0.3056 | 0.0157 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-ankle | side | 252 | 22.0101 | 34.0581 | -14.1444 | [-74.9902, 46.7013] | 0.4632 | 0.0003 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-knee | back | 299 | 8.4917 | 12.3222 | -0.4098 | [-24.5884, 23.7688] | 0.8692 | 0.7987 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-knee | front | 334 | 10.7896 | 16.5891 | -1.2768 | [-33.7437, 31.1902] | 0.7540 | 0.4333 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-knee | side | 517 | 14.7436 | 22.8804 | 8.1667 | [-33.7655, 50.0989] | 0.6654 | 0.7045 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:hip-knee-ankle | back | 52 | 10.5100 | 18.4170 | 2.9146 | [-33.0755, 38.9047] | 0.9811 | 0.8225 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:hip-knee-ankle | front | 240 | 12.0823 | 20.3790 | -2.7084 | [-42.3796, 36.9627] | 0.9717 | 0.6647 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:hip-knee-ankle | side | 801 | 13.8028 | 21.3884 | 8.3226 | [-30.3188, 46.9641] | 0.7680 | 0.7551 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-elbow-wrist | back | 299 | 18.7773 | 30.3939 | 11.6067 | [-43.5429, 66.7562] | 0.9739 | 0.6542 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-elbow-wrist | front | 452 | 19.3849 | 29.6704 | 5.3341 | [-51.9359, 62.6040] | 0.7700 | 0.6237 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-elbow-wrist | side | 584 | 26.5378 | 41.4014 | 1.6663 | [-79.4842, 82.8167] | 0.5013 | 0.3644 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-ankle | back | 6 | 8.7117 | 11.3657 | 8.3750 | [-8.1223, 24.8723] | 1.0000 | 0.1457 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-ankle | front | 7 | 14.3900 | 17.7232 | -14.3900 | [-36.2929, 7.5129] | 0.1944 | 0.6413 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-ankle | side | 144 | 25.9081 | 42.0953 | -15.6456 | [-92.5094, 61.2182] | 0.2647 | 0.0072 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-knee | back | 339 | 7.6178 | 10.8011 | -2.6440 | [-23.2005, 17.9124] | 0.9855 | 0.8620 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-knee | front | 416 | 11.6791 | 18.1966 | -8.0381 | [-40.0735, 23.9973] | 0.9391 | 0.6533 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-knee | side | 627 | 12.2167 | 18.8136 | 7.2707 | [-26.7663, 41.3076] | 0.8069 | 0.7909 | false |

## Độ bền theo điều kiện

| model_id | protocol | condition | pck_torso@0.2 | pck_bbox@0.2 | nme_torso | detection_rate |
| --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | camera_shake | 0.8063 | 0.9623 | 0.1848 | 0.9953 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | clean | 0.9342 | 0.9626 | 0.1400 | 0.9938 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | combined_gym | 0.5092 | 0.6531 | 0.4214 | 0.7657 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | downscale_0.25 | 0.9124 | 0.9539 | 0.1220 | 0.9861 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | downscale_0.5 | 0.9324 | 0.9631 | 0.1150 | 0.9912 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | jpeg_q10 | 0.8802 | 0.9309 | 0.1456 | 0.9713 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | low_light | 0.8552 | 0.9153 | 0.1716 | 0.9832 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | motion_blur | 0.8767 | 0.9313 | 0.1436 | 0.9736 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | occlusion | 0.8386 | 0.8726 | 0.1882 | 0.9297 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | camera_shake | 0.6705 | 0.8508 | 0.3780 | 0.9840 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | clean | 0.7956 | 0.8585 | 0.3304 | 0.9838 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | combined_gym | 0.1829 | 0.3041 | 1.1740 | 0.6215 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | downscale_0.25 | 0.6514 | 0.7471 | 0.4799 | 0.9542 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | downscale_0.5 | 0.7686 | 0.8374 | 0.3467 | 0.9840 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | jpeg_q10 | 0.3446 | 0.4115 | 0.6377 | 0.6166 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | low_light | 0.3162 | 0.4218 | 0.7484 | 0.7140 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | motion_blur | 0.5039 | 0.6289 | 0.6228 | 0.8912 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | occlusion | 0.6387 | 0.7121 | 0.6100 | 0.9675 |

## Độ trễ suy luận

| model_id | condition | protocol | p50 | p95 | mean | n | warmup_excluded |
| --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | camera_shake | full_frame | 12.6393 | 15.2279 | 13.0304 | 6119 | 10 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | full_frame | 12.5919 | 15.1279 | 12.9734 | 6119 | 10 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | combined_gym | full_frame | 13.5166 | 16.0961 | 13.8135 | 6119 | 10 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.25 | full_frame | 13.1768 | 15.9510 | 13.5797 | 6119 | 10 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | downscale_0.5 | full_frame | 13.0743 | 15.4340 | 13.4412 | 6119 | 10 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | jpeg_q10 | full_frame | 13.0328 | 15.8442 | 13.4360 | 6119 | 10 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | low_light | full_frame | 13.7478 | 16.4045 | 14.1165 | 6119 | 10 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | motion_blur | full_frame | 13.4656 | 16.2555 | 13.8552 | 6119 | 10 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | occlusion | full_frame | 12.8494 | 15.6998 | 13.2612 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | full_frame | 12.8258 | 15.6137 | 13.2413 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | full_frame | 12.6021 | 15.1777 | 13.0003 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | full_frame | 13.2708 | 16.1058 | 13.5897 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | full_frame | 13.0014 | 15.7579 | 13.3885 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | full_frame | 13.1781 | 15.8821 | 13.5714 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | full_frame | 12.7590 | 15.2910 | 12.9820 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | full_frame | 13.5287 | 16.2637 | 13.8364 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | full_frame | 13.3321 | 15.8649 | 13.6532 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | full_frame | 13.0111 | 15.7059 | 13.4067 | 6119 | 10 |

## Biểu đồ

- `bland-altman-angle_hip-knee-ankle.png`
- `bland-altman-angle_shoulder-elbow-wrist.png`
- `bland-altman-angle_shoulder-hip-ankle.png`
- `bland-altman-angle_shoulder-hip-knee.png`
- `pck-curve.png`

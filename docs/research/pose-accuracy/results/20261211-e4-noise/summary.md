# Báo cáo đánh giá độ chính xác khớp

## Độ chính xác khớp (PCK / PDJ / NME)

| model_id | dataset | split | condition | protocol | detection_rate | pck_torso@0.05 | pck_torso@0.1 | pck_torso@0.2 | pck_bbox@0.2 | pck_fliptol@0.2 | pdj | nme_torso |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | camera_shake | full_frame | 0.9414 | 0.2219 | 0.4184 | 0.7004 | 0.8566 | 0.7058 | 0.5153 | 0.2082 |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | clean | full_frame | 0.9437 | 0.3914 | 0.6382 | 0.8128 | 0.8666 | 0.8184 | 0.5996 | 0.1584 |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | combined_gym | full_frame | 0.2571 | 0.0287 | 0.0717 | 0.1543 | 0.2263 | 0.1586 | 0.1095 | 0.3451 |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | downscale_0.25 | full_frame | 0.8080 | 0.2565 | 0.4554 | 0.6274 | 0.7049 | 0.6429 | 0.4585 | 0.2540 |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | downscale_0.5 | full_frame | 0.9191 | 0.3479 | 0.5874 | 0.7692 | 0.8314 | 0.7785 | 0.5661 | 0.1722 |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | jpeg_q10 | full_frame | 0.8331 | 0.2590 | 0.4715 | 0.6600 | 0.7480 | 0.6721 | 0.4836 | 0.2034 |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | low_light | full_frame | 0.3803 | 0.1092 | 0.2128 | 0.3111 | 0.3657 | 0.3194 | 0.2298 | 0.2445 |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | motion_blur | full_frame | 0.7605 | 0.2250 | 0.4098 | 0.5751 | 0.6420 | 0.5821 | 0.4191 | 0.2457 |
| blazepose-full@0.10.30+5134a3aad27a | penn_action | test | occlusion | full_frame | 0.8465 | 0.2889 | 0.4951 | 0.6679 | 0.7386 | 0.6787 | 0.4824 | 0.2174 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | camera_shake | full_frame | 0.9840 | 0.1944 | 0.3897 | 0.6705 | 0.8508 | 0.6773 | 0.5424 | 0.3780 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | clean | full_frame | 0.9837 | 0.3296 | 0.5895 | 0.7954 | 0.8584 | 0.8050 | 0.6376 | 0.3304 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | combined_gym | full_frame | 0.6216 | 0.0302 | 0.0797 | 0.1827 | 0.3036 | 0.1888 | 0.1793 | 1.1770 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | downscale_0.25 | full_frame | 0.9540 | 0.2317 | 0.4427 | 0.6513 | 0.7471 | 0.6694 | 0.5327 | 0.4809 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | downscale_0.5 | full_frame | 0.9840 | 0.3056 | 0.5550 | 0.7689 | 0.8375 | 0.7802 | 0.6216 | 0.3467 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | jpeg_q10 | full_frame | 0.6166 | 0.1019 | 0.2195 | 0.3446 | 0.4116 | 0.3574 | 0.2804 | 0.6375 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | low_light | full_frame | 0.7140 | 0.0719 | 0.1746 | 0.3161 | 0.4216 | 0.3419 | 0.2674 | 0.7483 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | motion_blur | full_frame | 0.8912 | 0.1493 | 0.3141 | 0.5041 | 0.6290 | 0.5231 | 0.4179 | 0.6225 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | occlusion | full_frame | 0.9675 | 0.2470 | 0.4582 | 0.6389 | 0.7121 | 0.6460 | 0.5498 | 0.6096 |

## Sai số góc theo phép đo

| model_id | condition | measurement | view | n | mae | rmse | bias | loa | coverage | r2 | insufficient |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:hip-knee-ankle | back | 53 | 13.1970 | 16.6973 | -10.9136 | [-35.9192, 14.0920] | 1.0000 | 0.9189 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:hip-knee-ankle | front | 229 | 17.5627 | 27.6017 | -10.0780 | [-60.5527, 40.3967] | 0.9271 | 0.5232 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:hip-knee-ankle | side | 845 | 13.7955 | 23.3415 | 0.9910 | [-44.7442, 46.7262] | 0.8102 | 0.6881 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:shoulder-elbow-wrist | back | 306 | 20.8248 | 34.4641 | 11.8511 | [-51.6831, 75.3852] | 0.9967 | 0.6035 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:shoulder-elbow-wrist | front | 529 | 22.0059 | 35.1605 | 13.0902 | [-50.9308, 77.1112] | 0.9012 | 0.5627 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:shoulder-elbow-wrist | side | 980 | 16.8731 | 28.9063 | 4.7069 | [-51.2218, 60.6356] | 0.8412 | 0.6470 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:shoulder-hip-ankle | back | 6 | 119.4167 | 120.0801 | -119.4167 | [-146.4799, -92.3534] | 1.0000 | 0.3300 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:shoulder-hip-ankle | front | 20 | 12.9260 | 15.9636 | 2.4710 | [-29.2436, 34.1856] | 0.5556 | 0.1349 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:shoulder-hip-ankle | side | 462 | 6.6556 | 9.6703 | 0.5877 | [-18.3516, 19.5270] | 0.8493 | 0.1445 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:shoulder-hip-knee | back | 320 | 9.7494 | 15.4834 | -6.7449 | [-34.1044, 20.6145] | 0.9302 | 0.8372 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:shoulder-hip-knee | front | 365 | 15.1671 | 23.6654 | -10.1620 | [-52.1096, 31.7857] | 0.8239 | 0.4718 | false |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | angle:shoulder-hip-knee | side | 647 | 11.5318 | 18.5351 | -2.6896 | [-38.6617, 33.2826] | 0.8327 | 0.8063 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:hip-knee-ankle | back | 53 | 12.9453 | 16.3675 | -10.7977 | [-35.1375, 13.5421] | 1.0000 | 0.9242 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:hip-knee-ankle | front | 240 | 16.3324 | 26.8047 | -11.2265 | [-59.0335, 36.5805] | 0.9717 | 0.6065 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:hip-knee-ankle | side | 889 | 13.2610 | 22.2443 | 2.0238 | [-41.4186, 45.4663] | 0.8523 | 0.7170 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-elbow-wrist | back | 301 | 20.6059 | 34.7747 | 14.5305 | [-47.4958, 76.5567] | 0.9805 | 0.6281 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-elbow-wrist | front | 514 | 22.6621 | 35.5312 | 13.8261 | [-50.3888, 78.0410] | 0.8756 | 0.5580 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-elbow-wrist | side | 987 | 15.6911 | 26.3991 | 3.8722 | [-47.3363, 55.0806] | 0.8472 | 0.6951 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-ankle | back | 4 | 118.8725 | 120.3772 | -118.8725 | [-161.8133, -75.9317] | 0.6667 | 0.9212 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-ankle | front | 12 | 9.8300 | 10.9547 | 3.0617 | [-18.4707, 24.5940] | 0.3333 | 0.6625 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-ankle | side | 483 | 6.4374 | 8.6701 | 0.9157 | [-16.0002, 17.8316] | 0.8879 | 0.1953 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-knee | back | 311 | 9.3958 | 13.1558 | -6.4970 | [-28.9547, 15.9607] | 0.9041 | 0.8905 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-knee | front | 381 | 15.1175 | 23.7743 | -12.2934 | [-52.2302, 27.6435] | 0.8600 | 0.5883 | false |
| blazepose-full@0.10.30+5134a3aad27a | clean | angle:shoulder-hip-knee | side | 679 | 10.6028 | 16.3627 | -1.5242 | [-33.4793, 30.4309] | 0.8739 | 0.8426 | false |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:hip-knee-ankle | back | 2 | - | - | - | - | 0.0377 | - | true |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:hip-knee-ankle | front | 86 | 15.4498 | 20.9565 | -8.8865 | [-46.3037, 28.5307] | 0.3482 | 0.7055 | false |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:hip-knee-ankle | side | 149 | 19.7279 | 29.3299 | 8.3439 | [-46.9533, 63.6410] | 0.1429 | 0.5869 | false |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:shoulder-elbow-wrist | back | 53 | 46.3592 | 66.7475 | 41.3540 | [-62.3201, 145.0280] | 0.1726 | 0.1331 | false |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:shoulder-elbow-wrist | front | 70 | 31.4497 | 43.9938 | 14.4046 | [-67.6585, 96.4677] | 0.1193 | 0.4165 | false |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:shoulder-elbow-wrist | side | 143 | 32.6319 | 47.6001 | 7.1552 | [-85.4051, 99.7155] | 0.1227 | 0.1689 | false |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:shoulder-hip-ankle | back | 0 | - | - | - | - | 0.0000 | - | true |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:shoulder-hip-ankle | front | 0 | - | - | - | - | 0.0000 | - | true |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:shoulder-hip-ankle | side | 64 | 25.0581 | 42.4051 | -18.2209 | [-93.8643, 57.4224] | 0.1176 | 0.0003 | false |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:shoulder-hip-knee | back | 69 | 8.8791 | 17.6591 | -3.5354 | [-37.6949, 30.6242] | 0.2006 | 0.3425 | false |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:shoulder-hip-knee | front | 96 | 17.6354 | 25.2856 | -8.3037 | [-55.3606, 38.7531] | 0.2167 | 0.2322 | false |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | angle:shoulder-hip-knee | side | 119 | 16.0624 | 26.2991 | 7.0499 | [-42.8197, 56.9195] | 0.1532 | 0.5886 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:hip-knee-ankle | back | 51 | 11.9882 | 15.0306 | -8.1145 | [-33.1591, 16.9301] | 0.9623 | 0.9090 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:hip-knee-ankle | front | 220 | 19.0950 | 32.4488 | -10.1351 | [-70.6905, 50.4204] | 0.8907 | 0.4225 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:hip-knee-ankle | side | 594 | 17.7492 | 28.3436 | 7.8592 | [-45.5610, 61.2794] | 0.5695 | 0.5771 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:shoulder-elbow-wrist | back | 274 | 25.2647 | 42.4121 | 20.9341 | [-51.4941, 93.3622] | 0.8925 | 0.5049 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:shoulder-elbow-wrist | front | 417 | 22.2591 | 33.3404 | 10.3761 | [-51.8005, 72.5527] | 0.7104 | 0.5637 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:shoulder-elbow-wrist | side | 737 | 19.7989 | 33.7031 | 4.1561 | [-61.4424, 69.7545] | 0.6326 | 0.5176 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:shoulder-hip-ankle | back | 1 | - | - | - | - | 0.1667 | - | true |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:shoulder-hip-ankle | front | 17 | 10.8376 | 15.9964 | 2.6859 | [-29.1732, 34.5450] | 0.4722 | 0.1193 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:shoulder-hip-ankle | side | 402 | 7.2719 | 10.6954 | -0.1178 | [-21.1055, 20.8700] | 0.7390 | 0.1787 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:shoulder-hip-knee | back | 267 | 10.4800 | 16.3797 | -7.0216 | [-36.0809, 22.0377] | 0.7762 | 0.8094 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:shoulder-hip-knee | front | 349 | 15.9614 | 24.6693 | -10.6936 | [-54.3290, 32.9418] | 0.7878 | 0.4319 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | angle:shoulder-hip-knee | side | 446 | 14.2001 | 21.9970 | 0.9014 | [-42.2250, 44.0277] | 0.5740 | 0.7219 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:hip-knee-ankle | back | 53 | 12.3509 | 15.6712 | -9.3343 | [-34.2429, 15.5742] | 1.0000 | 0.9140 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:hip-knee-ankle | front | 239 | 16.5159 | 28.2610 | -12.4126 | [-62.2799, 37.4546] | 0.9676 | 0.6104 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:hip-knee-ankle | side | 761 | 14.6899 | 24.2475 | 2.9643 | [-44.2355, 50.1640] | 0.7296 | 0.6648 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:shoulder-elbow-wrist | back | 299 | 23.3583 | 40.0198 | 15.4241 | [-57.0762, 87.9244] | 0.9739 | 0.5183 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:shoulder-elbow-wrist | front | 507 | 22.8893 | 36.1111 | 14.4271 | [-50.5208, 79.3750] | 0.8637 | 0.5455 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:shoulder-elbow-wrist | side | 932 | 16.7882 | 28.0414 | 2.4655 | [-52.3123, 57.2432] | 0.8000 | 0.6538 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:shoulder-hip-ankle | back | 0 | - | - | - | - | 0.0000 | - | true |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:shoulder-hip-ankle | front | 15 | 11.9713 | 14.5615 | -5.7447 | [-32.8907, 21.4014] | 0.4167 | 0.5090 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:shoulder-hip-ankle | side | 477 | 7.4556 | 12.2516 | -0.7178 | [-24.7148, 23.2792] | 0.8768 | 0.1630 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:shoulder-hip-knee | back | 308 | 9.5408 | 13.3162 | -6.6535 | [-29.2985, 15.9915] | 0.8953 | 0.8882 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:shoulder-hip-knee | front | 386 | 15.4470 | 24.0118 | -12.3818 | [-52.7577, 27.9941] | 0.8713 | 0.5874 | false |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | angle:shoulder-hip-knee | side | 593 | 11.8054 | 17.6709 | -0.6942 | [-35.3317, 33.9433] | 0.7632 | 0.8156 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:hip-knee-ankle | back | 45 | 13.6167 | 18.9663 | -3.4700 | [-40.4295, 33.4895] | 0.8491 | 0.8160 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:hip-knee-ankle | front | 233 | 16.5045 | 25.6311 | -5.9135 | [-54.9004, 43.0733] | 0.9433 | 0.5131 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:hip-knee-ankle | side | 662 | 21.8671 | 32.4775 | 15.4236 | [-40.6384, 71.4856] | 0.6347 | 0.5256 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:shoulder-elbow-wrist | back | 276 | 23.4094 | 39.3102 | 13.5226 | [-58.9546, 85.9999] | 0.8990 | 0.5213 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:shoulder-elbow-wrist | front | 412 | 27.5180 | 41.1869 | 12.2444 | [-64.9258, 89.4147] | 0.7019 | 0.4506 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:shoulder-elbow-wrist | side | 763 | 19.6644 | 33.0325 | 4.1960 | [-60.0653, 68.4574] | 0.6549 | 0.5381 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:shoulder-hip-ankle | back | 0 | - | - | - | - | 0.0000 | - | true |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:shoulder-hip-ankle | front | 12 | 19.7233 | 26.6416 | -9.6500 | [-60.4859, 41.1859] | 0.3333 | 0.0008 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:shoulder-hip-ankle | side | 432 | 6.6387 | 9.3871 | 1.2207 | [-17.0430, 19.4844] | 0.7941 | 0.1751 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:shoulder-hip-knee | back | 278 | 9.4402 | 12.9314 | -5.0721 | [-28.4287, 18.2846] | 0.8081 | 0.8498 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:shoulder-hip-knee | front | 372 | 15.4924 | 24.0078 | -9.3179 | [-52.7429, 34.1071] | 0.8397 | 0.4508 | false |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | angle:shoulder-hip-knee | side | 531 | 16.0887 | 24.0696 | 7.6859 | [-37.0630, 52.4347] | 0.6834 | 0.6703 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:hip-knee-ankle | back | 4 | 11.8350 | 12.3538 | 11.8350 | [3.8172, 19.8528] | 0.0755 | 0.9474 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:hip-knee-ankle | front | 160 | 18.0553 | 27.0831 | -15.2027 | [-59.2714, 28.8660] | 0.6478 | 0.7441 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:hip-knee-ankle | side | 180 | 21.2754 | 34.4744 | 10.6016 | [-53.8733, 75.0764] | 0.1726 | 0.3600 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:shoulder-elbow-wrist | back | 76 | 34.4387 | 52.3105 | 30.2579 | [-53.9338, 114.4496] | 0.2476 | 0.3610 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:shoulder-elbow-wrist | front | 132 | 37.0702 | 54.1895 | 17.7692 | [-82.9520, 118.4905] | 0.2249 | 0.2288 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:shoulder-elbow-wrist | side | 202 | 31.1231 | 46.3251 | 9.4083 | [-79.7175, 98.5341] | 0.1734 | 0.2275 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:shoulder-hip-ankle | back | 0 | - | - | - | - | 0.0000 | - | true |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:shoulder-hip-ankle | front | 0 | - | - | - | - | 0.0000 | - | true |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:shoulder-hip-ankle | side | 127 | 10.2487 | 17.8069 | -1.5622 | [-36.4668, 33.3424] | 0.2335 | 0.0079 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:shoulder-hip-knee | back | 97 | 7.9680 | 15.9523 | -2.8268 | [-33.7584, 28.1048] | 0.2820 | 0.5034 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:shoulder-hip-knee | front | 212 | 18.9823 | 27.5936 | -16.8282 | [-59.7913, 26.1349] | 0.4786 | 0.5789 | false |
| blazepose-full@0.10.30+5134a3aad27a | low_light | angle:shoulder-hip-knee | side | 155 | 20.0722 | 30.7716 | 11.7597 | [-44.1555, 67.6748] | 0.1995 | 0.4916 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:hip-knee-ankle | back | 42 | 12.2493 | 15.9947 | -9.2736 | [-35.1258, 16.5787] | 0.7925 | 0.9072 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:hip-knee-ankle | front | 203 | 16.3490 | 24.4052 | -7.9787 | [-53.2961, 37.3387] | 0.8219 | 0.5820 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:hip-knee-ankle | side | 450 | 17.4684 | 25.7258 | 5.1679 | [-44.2818, 54.6176] | 0.4314 | 0.6245 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:shoulder-elbow-wrist | back | 234 | 30.9260 | 50.0380 | 21.7898 | [-66.6867, 110.2663] | 0.7622 | 0.3168 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:shoulder-elbow-wrist | front | 348 | 25.4735 | 37.6015 | 8.1830 | [-63.8530, 80.2191] | 0.5928 | 0.4561 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:shoulder-elbow-wrist | side | 725 | 21.8488 | 35.3948 | 4.0837 | [-64.8744, 73.0418] | 0.6223 | 0.4513 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:shoulder-hip-ankle | back | 1 | - | - | - | - | 0.1667 | - | true |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:shoulder-hip-ankle | front | 11 | 13.1282 | 19.2534 | -6.1518 | [-43.6556, 31.3520] | 0.3056 | 0.6801 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:shoulder-hip-ankle | side | 426 | 8.9781 | 14.8314 | -1.8912 | [-30.7573, 26.9750] | 0.7831 | 0.0541 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:shoulder-hip-knee | back | 239 | 12.5659 | 23.0791 | -7.7617 | [-50.4513, 34.9279] | 0.6948 | 0.6071 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:shoulder-hip-knee | front | 287 | 16.1757 | 23.8114 | -10.2397 | [-52.4480, 31.9685] | 0.6479 | 0.4486 | false |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | angle:shoulder-hip-knee | side | 364 | 17.3238 | 27.8605 | -4.3326 | [-58.3491, 49.6840] | 0.4685 | 0.5826 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:hip-knee-ankle | back | 50 | 17.2490 | 22.3425 | -7.0762 | [-49.0348, 34.8824] | 0.9434 | 0.7936 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:hip-knee-ankle | front | 229 | 17.8457 | 27.6853 | -8.3806 | [-60.2112, 43.4500] | 0.9271 | 0.5260 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:hip-knee-ankle | side | 728 | 14.2233 | 22.2803 | 3.5029 | [-39.6530, 46.6587] | 0.6980 | 0.7211 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:shoulder-elbow-wrist | back | 276 | 23.1196 | 39.4101 | 16.8227 | [-53.1571, 86.8025] | 0.8990 | 0.5340 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:shoulder-elbow-wrist | front | 427 | 25.4234 | 39.8241 | 14.1742 | [-58.8553, 87.2037] | 0.7274 | 0.4427 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:shoulder-elbow-wrist | side | 767 | 18.1643 | 31.5451 | 3.1660 | [-58.3903, 64.7222] | 0.6584 | 0.5629 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:shoulder-hip-ankle | back | 3 | 71.4033 | 76.5083 | -71.4033 | [-137.3665, -5.4402] | 0.5000 | 0.5534 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:shoulder-hip-ankle | front | 17 | 26.2929 | 35.3259 | -19.4706 | [-79.0208, 40.0796] | 0.4722 | 0.0357 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:shoulder-hip-ankle | side | 397 | 9.9224 | 21.3533 | -2.6529 | [-44.2336, 38.9278] | 0.7298 | 0.0225 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:shoulder-hip-knee | back | 293 | 11.9447 | 21.4584 | -7.3209 | [-46.9237, 32.2819] | 0.8517 | 0.6320 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:shoulder-hip-knee | front | 370 | 16.7293 | 25.7015 | -10.0484 | [-56.4766, 36.3798] | 0.8352 | 0.3463 | false |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | angle:shoulder-hip-knee | side | 591 | 11.7571 | 17.1978 | 1.6160 | [-31.9710, 35.2030] | 0.7606 | 0.8202 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:hip-knee-ankle | back | 53 | 9.2330 | 15.9014 | 2.5760 | [-28.4734, 33.6255] | 1.0000 | 0.8669 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:hip-knee-ankle | front | 243 | 12.4518 | 17.3507 | 5.6033 | [-26.6482, 37.8549] | 0.9838 | 0.7022 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:hip-knee-ankle | side | 917 | 10.3634 | 14.5032 | 5.0863 | [-21.5491, 31.7217] | 0.8792 | 0.8761 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-elbow-wrist | back | 306 | 19.7728 | 30.3585 | 14.0319 | [-38.8200, 66.8837] | 0.9967 | 0.6859 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-elbow-wrist | front | 520 | 21.1025 | 32.2812 | 4.0383 | [-58.7963, 66.8728] | 0.8859 | 0.5722 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-elbow-wrist | side | 815 | 28.2948 | 42.6225 | -3.8776 | [-87.1224, 79.3671] | 0.6996 | 0.3116 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-ankle | back | 6 | 8.6850 | 11.5030 | 8.2850 | [-8.8483, 25.4183] | 1.0000 | 0.0821 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-ankle | front | 20 | 16.3020 | 22.8819 | -12.8580 | [-50.9198, 25.2038] | 0.5556 | 0.1961 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-ankle | side | 362 | 10.5175 | 16.7101 | -3.3220 | [-35.4645, 28.8204] | 0.6654 | 0.0190 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-knee | back | 341 | 7.0994 | 10.2731 | -1.5268 | [-21.4677, 18.4141] | 0.9913 | 0.8780 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-knee | front | 408 | 10.1606 | 16.9639 | -4.6677 | [-36.6727, 27.3373] | 0.9210 | 0.6272 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | angle:shoulder-hip-knee | side | 683 | 9.3022 | 12.7997 | 4.1125 | [-19.6622, 27.8871] | 0.8790 | 0.9011 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | back | 53 | 10.9321 | 16.1196 | 3.4962 | [-27.6412, 34.6337] | 1.0000 | 0.8679 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | front | 242 | 12.3130 | 17.7097 | 5.6259 | [-27.3553, 38.6070] | 0.9798 | 0.6758 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | side | 926 | 10.5024 | 14.4306 | 5.0525 | [-21.4556, 31.5606] | 0.8878 | 0.8761 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | back | 307 | 19.5228 | 29.6081 | 13.5436 | [-38.1451, 65.2324] | 1.0000 | 0.6983 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | front | 515 | 22.0332 | 34.5720 | 2.9809 | [-64.5936, 70.5553] | 0.8773 | 0.5135 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | side | 839 | 29.3286 | 45.2803 | -4.8387 | [-93.1325, 83.4551] | 0.7202 | 0.2758 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | back | 6 | 9.1800 | 11.1474 | 7.2433 | [-10.9496, 25.4363] | 1.0000 | 0.0086 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | front | 19 | 23.0916 | 37.2375 | -20.8000 | [-82.9970, 41.3970] | 0.5278 | 0.1228 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | side | 367 | 11.0678 | 17.5720 | -2.3159 | [-36.5033, 31.8715] | 0.6746 | 0.0061 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | back | 339 | 7.4449 | 11.6621 | -0.8681 | [-23.6960, 21.9599] | 0.9855 | 0.8315 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | front | 407 | 10.0189 | 16.6410 | -4.9369 | [-36.1232, 26.2495] | 0.9187 | 0.6145 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | side | 691 | 9.5068 | 12.9666 | 3.7516 | [-20.5935, 28.0967] | 0.8893 | 0.8960 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:hip-knee-ankle | back | 21 | 15.6886 | 22.3662 | 10.7362 | [-28.6706, 50.1429] | 0.3962 | 0.8199 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:hip-knee-ankle | front | 117 | 16.0997 | 24.6642 | -0.7460 | [-49.2734, 47.7815] | 0.4737 | 0.4103 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:hip-knee-ankle | side | 255 | 27.8617 | 39.4348 | 20.3483 | [-45.9896, 86.6863] | 0.2445 | 0.3420 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-elbow-wrist | back | 131 | 45.1924 | 63.3361 | 9.5094 | [-113.6932, 132.7120] | 0.4267 | 0.0486 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-elbow-wrist | front | 187 | 46.1738 | 62.7161 | 4.8471 | [-118.0379, 127.7320] | 0.3186 | 0.0717 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-elbow-wrist | side | 178 | 51.3102 | 65.5425 | -8.0279 | [-135.8837, 119.8279] | 0.1528 | 0.0070 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-ankle | back | 4 | 10.1325 | 12.1107 | 8.0325 | [-12.4803, 28.5453] | 0.6667 | 0.1711 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-ankle | front | 2 | - | - | - | - | 0.0556 | - | true |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-ankle | side | 48 | 15.6646 | 28.2227 | -11.1329 | [-62.5018, 40.2360] | 0.0882 | 0.0200 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-knee | back | 163 | 9.6364 | 15.0230 | -0.7557 | [-30.2542, 28.7428] | 0.4738 | 0.6952 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-knee | front | 240 | 13.0739 | 21.3818 | -4.8635 | [-45.7585, 36.0314] | 0.5418 | 0.3664 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-knee | side | 220 | 24.0952 | 34.2729 | 17.3889 | [-40.6298, 75.4077] | 0.2831 | 0.3527 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:hip-knee-ankle | back | 53 | 9.7306 | 12.6822 | 5.0396 | [-17.9889, 28.0681] | 1.0000 | 0.9274 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:hip-knee-ankle | front | 237 | 15.5527 | 23.4888 | 8.4773 | [-34.5488, 51.5033] | 0.9595 | 0.4087 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:hip-knee-ankle | side | 830 | 15.3193 | 22.3043 | 11.3480 | [-26.3099, 49.0060] | 0.7958 | 0.7596 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-elbow-wrist | back | 299 | 26.6996 | 39.9488 | 13.4753 | [-60.3589, 87.3094] | 0.9739 | 0.4539 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-elbow-wrist | front | 492 | 31.7175 | 47.5794 | 4.9240 | [-87.9252, 97.7733] | 0.8382 | 0.2304 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-elbow-wrist | side | 638 | 31.4199 | 46.1713 | 2.3618 | [-88.0864, 92.8101] | 0.5476 | 0.2145 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-ankle | back | 6 | 19.0867 | 21.4260 | 11.3100 | [-27.7619, 50.3819] | 1.0000 | 0.7781 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-ankle | front | 15 | 21.9300 | 28.7477 | -17.8753 | [-63.5527, 27.8020] | 0.4167 | 0.3130 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-ankle | side | 291 | 15.1409 | 25.5029 | -8.3514 | [-55.6623, 38.9596] | 0.5349 | 0.0216 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-knee | back | 338 | 6.7816 | 10.1458 | 0.1107 | [-19.8033, 20.0247] | 0.9826 | 0.8601 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-knee | front | 398 | 11.2862 | 19.0302 | -1.9118 | [-39.0689, 35.2453] | 0.8984 | 0.3925 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | angle:shoulder-hip-knee | side | 619 | 12.0662 | 16.8987 | 8.1092 | [-20.9731, 37.1915] | 0.7967 | 0.8486 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:hip-knee-ankle | back | 53 | 10.3211 | 16.5997 | 4.9223 | [-26.4472, 36.2917] | 1.0000 | 0.8617 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:hip-knee-ankle | front | 238 | 13.1118 | 18.7795 | 6.9244 | [-27.3620, 41.2108] | 0.9636 | 0.6018 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:hip-knee-ankle | side | 883 | 11.0463 | 15.1490 | 6.0104 | [-21.2602, 33.2809] | 0.8466 | 0.8692 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-elbow-wrist | back | 306 | 21.6400 | 33.7633 | 13.9299 | [-46.4501, 74.3099] | 0.9967 | 0.6070 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-elbow-wrist | front | 527 | 23.2667 | 35.0151 | 3.3788 | [-64.9954, 71.7531] | 0.8978 | 0.5051 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-elbow-wrist | side | 794 | 30.3775 | 45.9726 | -2.5918 | [-92.6114, 87.4278] | 0.6815 | 0.2377 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-ankle | back | 6 | 11.6633 | 14.3113 | 11.6633 | [-6.1430, 29.4697] | 1.0000 | 0.1372 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-ankle | front | 19 | 23.2089 | 32.4738 | -19.1026 | [-71.9845, 33.7792] | 0.5278 | 0.1540 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-ankle | side | 354 | 10.6424 | 16.6190 | -3.5024 | [-35.3892, 28.3845] | 0.6507 | 0.0431 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-knee | back | 340 | 7.2078 | 11.1050 | -0.1822 | [-21.9771, 21.6128] | 0.9884 | 0.8364 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-knee | front | 407 | 10.1067 | 16.9356 | -3.9645 | [-36.2758, 28.3467] | 0.9187 | 0.5876 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | angle:shoulder-hip-knee | side | 667 | 10.0505 | 13.8052 | 5.0664 | [-20.1226, 30.2554] | 0.8584 | 0.8874 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:hip-knee-ankle | back | 32 | 28.0969 | 37.1985 | 23.4750 | [-33.9871, 80.9371] | 0.6038 | 0.4752 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:hip-knee-ankle | front | 181 | 20.8538 | 34.0228 | 3.3809 | [-63.1579, 69.9197] | 0.7328 | 0.1792 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:hip-knee-ankle | side | 442 | 35.2639 | 47.0723 | 33.9246 | [-30.1091, 97.9582] | 0.4238 | 0.2573 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-elbow-wrist | back | 145 | 36.2013 | 52.6296 | 24.0329 | [-68.0561, 116.1219] | 0.4723 | 0.2535 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-elbow-wrist | front | 255 | 35.8228 | 51.4914 | 5.9937 | [-94.4406, 106.4279] | 0.4344 | 0.2100 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-elbow-wrist | side | 312 | 44.9549 | 58.9689 | 5.9756 | [-109.1932, 121.1444] | 0.2678 | 0.0359 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-ankle | back | 5 | 15.5520 | 16.0917 | 15.5520 | [6.4962, 24.6078] | 0.8333 | 0.6390 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-ankle | front | 2 | - | - | - | - | 0.0556 | - | true |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-ankle | side | 104 | 12.3942 | 22.4964 | -5.6648 | [-48.5437, 37.2141] | 0.1912 | 0.0203 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-knee | back | 168 | 9.5483 | 16.6098 | 4.8383 | [-26.3981, 36.0748] | 0.4884 | 0.5917 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-knee | front | 265 | 15.1229 | 28.3418 | -6.2308 | [-60.5242, 48.0626] | 0.5982 | 0.2704 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | angle:shoulder-hip-knee | side | 324 | 24.0897 | 35.3576 | 21.4729 | [-33.6695, 76.6154] | 0.4170 | 0.4189 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:hip-knee-ankle | back | 24 | 15.8892 | 22.0674 | 8.3433 | [-32.5595, 49.2462] | 0.4528 | 0.7566 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:hip-knee-ankle | front | 184 | 16.5748 | 23.6262 | 9.3414 | [-33.3086, 51.9915] | 0.7449 | 0.3474 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:hip-knee-ankle | side | 315 | 29.5558 | 43.4233 | 18.0441 | [-59.4926, 95.5808] | 0.3020 | 0.2709 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-elbow-wrist | back | 188 | 56.3341 | 72.6086 | 6.1952 | [-135.9774, 148.3677] | 0.6124 | 0.0007 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-elbow-wrist | front | 325 | 47.4968 | 63.5116 | -5.5123 | [-129.7164, 118.6918] | 0.5537 | 0.0458 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-elbow-wrist | side | 323 | 56.7540 | 71.2811 | -15.8536 | [-152.2765, 120.5694] | 0.2773 | 0.0001 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-ankle | back | 4 | 9.9150 | 12.1911 | 8.1650 | [-12.3237, 28.6537] | 0.6667 | 0.6454 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-ankle | front | 4 | 19.9675 | 23.2330 | -19.9675 | [-46.8487, 6.9137] | 0.1111 | 0.9424 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-ankle | side | 120 | 17.5405 | 30.2800 | -10.0198 | [-66.2599, 46.2203] | 0.2206 | 0.0012 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-knee | back | 214 | 10.2129 | 18.1047 | -0.2532 | [-35.8181, 35.3117] | 0.6221 | 0.5655 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-knee | front | 307 | 10.8539 | 18.4849 | -2.1362 | [-38.1826, 33.9103] | 0.6930 | 0.4115 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-knee | side | 261 | 24.9894 | 39.1452 | 7.7021 | [-67.6672, 83.0715] | 0.3359 | 0.2366 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:hip-knee-ankle | back | 51 | 12.2453 | 19.8605 | 1.0908 | [-38.1637, 40.3453] | 0.9623 | 0.7939 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:hip-knee-ankle | front | 212 | 15.0938 | 22.1236 | 7.6158 | [-33.1926, 48.4242] | 0.8583 | 0.4099 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:hip-knee-ankle | side | 684 | 15.8308 | 23.9826 | 9.6773 | [-33.3634, 52.7179] | 0.6558 | 0.7056 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-elbow-wrist | back | 267 | 49.2596 | 64.5774 | 8.4667 | [-117.2480, 134.1815] | 0.8697 | 0.0173 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-elbow-wrist | front | 432 | 45.7940 | 61.4441 | -8.0656 | [-127.5923, 111.4611] | 0.7359 | 0.0513 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-elbow-wrist | side | 528 | 41.8448 | 57.0636 | -2.3451 | [-114.2013, 109.5111] | 0.4532 | 0.0424 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-ankle | back | 6 | 14.9533 | 17.9939 | 7.5433 | [-27.5321, 42.6187] | 1.0000 | 0.7023 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-ankle | front | 11 | 39.2936 | 44.7508 | -34.7391 | [-92.7304, 23.2522] | 0.3056 | 0.0158 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-ankle | side | 253 | 21.9691 | 34.0100 | -14.0613 | [-74.8772, 46.7546] | 0.4651 | 0.0003 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-knee | back | 299 | 8.4898 | 12.3149 | -0.4056 | [-24.5702, 23.7591] | 0.8692 | 0.7989 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-knee | front | 334 | 10.7665 | 16.5802 | -1.2518 | [-33.7049, 31.2013] | 0.7540 | 0.4335 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-knee | side | 516 | 14.5894 | 22.5264 | 8.0008 | [-33.3122, 49.3138] | 0.6641 | 0.7123 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:hip-knee-ankle | back | 52 | 10.5198 | 18.4334 | 2.9225 | [-33.0980, 38.9430] | 0.9811 | 0.8222 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:hip-knee-ankle | front | 240 | 12.0768 | 20.3628 | -2.6994 | [-42.3409, 36.9422] | 0.9717 | 0.6649 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:hip-knee-ankle | side | 801 | 13.8065 | 21.3911 | 8.3272 | [-30.3164, 46.9707] | 0.7680 | 0.7550 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-elbow-wrist | back | 299 | 18.7785 | 30.3926 | 11.6055 | [-43.5423, 66.7532] | 0.9739 | 0.6542 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-elbow-wrist | front | 452 | 19.3885 | 29.6742 | 5.3371 | [-51.9393, 62.6135] | 0.7700 | 0.6235 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-elbow-wrist | side | 582 | 26.3353 | 41.2116 | 1.5534 | [-79.2334, 82.3401] | 0.4996 | 0.3701 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-ankle | back | 6 | 8.7067 | 11.3631 | 8.3733 | [-8.1197, 24.8663] | 1.0000 | 0.1462 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-ankle | front | 7 | 14.3843 | 17.7162 | -14.3843 | [-36.2787, 7.5101] | 0.1944 | 0.6418 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-ankle | side | 143 | 26.0868 | 42.3135 | -15.7539 | [-92.9966, 61.4888] | 0.2629 | 0.0074 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-knee | back | 339 | 7.6161 | 10.8008 | -2.6427 | [-23.1992, 17.9139] | 0.9855 | 0.8619 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-knee | front | 416 | 11.6703 | 18.1846 | -8.0398 | [-40.0475, 23.9678] | 0.9391 | 0.6534 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-knee | side | 628 | 12.2089 | 18.8021 | 7.2766 | [-26.7308, 41.2840] | 0.8082 | 0.7913 | false |

## Độ bền theo điều kiện

| model_id | protocol | condition | pck_torso@0.2 | pck_bbox@0.2 | nme_torso | detection_rate |
| --- | --- | --- | --- | --- | --- | --- |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | camera_shake | 0.7004 | 0.8566 | 0.2082 | 0.9414 |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | clean | 0.8128 | 0.8666 | 0.1584 | 0.9437 |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | combined_gym | 0.1543 | 0.2263 | 0.3451 | 0.2571 |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | downscale_0.25 | 0.6274 | 0.7049 | 0.2540 | 0.8080 |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | downscale_0.5 | 0.7692 | 0.8314 | 0.1722 | 0.9191 |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | jpeg_q10 | 0.6600 | 0.7480 | 0.2034 | 0.8331 |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | low_light | 0.3111 | 0.3657 | 0.2445 | 0.3803 |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | motion_blur | 0.5751 | 0.6420 | 0.2457 | 0.7605 |
| blazepose-full@0.10.30+5134a3aad27a | full_frame | occlusion | 0.6679 | 0.7386 | 0.2174 | 0.8465 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | camera_shake | 0.6705 | 0.8508 | 0.3780 | 0.9840 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | clean | 0.7954 | 0.8584 | 0.3304 | 0.9837 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | combined_gym | 0.1827 | 0.3036 | 1.1770 | 0.6216 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | downscale_0.25 | 0.6513 | 0.7471 | 0.4809 | 0.9540 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | downscale_0.5 | 0.7689 | 0.8375 | 0.3467 | 0.9840 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | jpeg_q10 | 0.3446 | 0.4116 | 0.6375 | 0.6166 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | low_light | 0.3161 | 0.4216 | 0.7483 | 0.7140 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | motion_blur | 0.5041 | 0.6290 | 0.6225 | 0.8912 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | occlusion | 0.6389 | 0.7121 | 0.6096 | 0.9675 |

## Độ trễ suy luận

| model_id | condition | protocol | p50 | p95 | mean | n | warmup_excluded |
| --- | --- | --- | --- | --- | --- | --- | --- |
| blazepose-full@0.10.30+5134a3aad27a | camera_shake | full_frame | 15.7764 | 27.5349 | 17.7736 | 6119 | 10 |
| blazepose-full@0.10.30+5134a3aad27a | clean | full_frame | 14.6173 | 25.6723 | 16.0601 | 6119 | 10 |
| blazepose-full@0.10.30+5134a3aad27a | combined_gym | full_frame | 11.7433 | 26.5709 | 14.3388 | 6119 | 10 |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.25 | full_frame | 14.9573 | 26.6086 | 16.5367 | 6119 | 10 |
| blazepose-full@0.10.30+5134a3aad27a | downscale_0.5 | full_frame | 15.1511 | 27.2073 | 16.8849 | 6119 | 10 |
| blazepose-full@0.10.30+5134a3aad27a | jpeg_q10 | full_frame | 15.1184 | 27.3616 | 17.2000 | 6119 | 10 |
| blazepose-full@0.10.30+5134a3aad27a | low_light | full_frame | 14.3779 | 27.5859 | 15.3084 | 6119 | 10 |
| blazepose-full@0.10.30+5134a3aad27a | motion_blur | full_frame | 15.8174 | 28.5162 | 17.7116 | 6119 | 10 |
| blazepose-full@0.10.30+5134a3aad27a | occlusion | full_frame | 15.4254 | 27.6219 | 17.4133 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | camera_shake | full_frame | 24.7206 | 32.8759 | 25.4854 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | full_frame | 23.6326 | 31.3913 | 24.6570 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | full_frame | 24.9782 | 39.8590 | 26.4553 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.25 | full_frame | 22.9007 | 30.6686 | 23.7485 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | downscale_0.5 | full_frame | 22.6636 | 31.5962 | 24.1048 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | jpeg_q10 | full_frame | 24.7068 | 36.6349 | 25.8424 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | full_frame | 23.1879 | 30.2468 | 23.9371 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | full_frame | 23.8742 | 31.4105 | 24.8651 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | full_frame | 24.2398 | 32.9160 | 24.7459 | 6119 | 10 |

## Biểu đồ

- `bland-altman-angle_hip-knee-ankle.png`
- `bland-altman-angle_shoulder-elbow-wrist.png`
- `bland-altman-angle_shoulder-hip-ankle.png`
- `bland-altman-angle_shoulder-hip-knee.png`
- `pck-curve.png`

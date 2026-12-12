# Báo cáo đánh giá độ chính xác khớp

## Độ chính xác khớp (PCK / PDJ / NME)

| model_id | dataset | split | condition | protocol | detection_rate | pck_torso@0.05 | pck_torso@0.1 | pck_torso@0.2 | pck_bbox@0.2 | pck_fliptol@0.2 | pdj | nme_torso |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | penn_action | test | clean | full_frame | 0.9871 | 0.4859 | 0.7706 | 0.9290 | 0.9674 | 0.9346 | 0.7370 | 0.0947 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | penn_action | test | combined_gym | full_frame | 0.2320 | 0.0127 | 0.0356 | 0.0799 | 0.1200 | 0.0853 | 0.0730 | 0.8951 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | penn_action | test | low_light | full_frame | 0.3124 | 0.0451 | 0.1058 | 0.1823 | 0.2455 | 0.1985 | 0.1490 | 0.4943 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | penn_action | test | motion_blur | full_frame | 0.6322 | 0.1961 | 0.3508 | 0.4874 | 0.5603 | 0.5003 | 0.4039 | 0.3147 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | penn_action | test | occlusion | full_frame | 0.9132 | 0.4201 | 0.6854 | 0.8382 | 0.8800 | 0.8428 | 0.6669 | 0.1338 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | clean | full_frame | 0.9837 | 0.3296 | 0.5895 | 0.7954 | 0.8584 | 0.8050 | 0.6376 | 0.3304 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | combined_gym | full_frame | 0.6216 | 0.0302 | 0.0797 | 0.1827 | 0.3036 | 0.1888 | 0.1793 | 1.1770 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | low_light | full_frame | 0.7140 | 0.0719 | 0.1746 | 0.3161 | 0.4216 | 0.3419 | 0.2674 | 0.7483 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | motion_blur | full_frame | 0.8912 | 0.1493 | 0.3141 | 0.5041 | 0.6290 | 0.5231 | 0.4179 | 0.6225 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | occlusion | full_frame | 0.9675 | 0.2470 | 0.4582 | 0.6389 | 0.7121 | 0.6460 | 0.5498 | 0.6096 |

## Sai số góc theo phép đo

| model_id | condition | measurement | view | n | mae | rmse | bias | loa | coverage | r2 | insufficient |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:hip-knee-ankle | back | 53 | 11.5130 | 15.4341 | 0.3613 | [-30.1706, 30.8932] | 1.0000 | 0.8662 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:hip-knee-ankle | front | 239 | 10.1247 | 13.8296 | 3.4822 | [-22.8056, 29.7700] | 0.9676 | 0.7745 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:hip-knee-ankle | side | 966 | 8.2284 | 10.9982 | -1.0482 | [-22.5177, 20.4213] | 0.9262 | 0.9150 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-elbow-wrist | back | 302 | 9.8986 | 12.8678 | -1.3581 | [-26.4798, 23.7636] | 0.9837 | 0.9248 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-elbow-wrist | front | 569 | 11.4795 | 16.7309 | -3.0430 | [-35.3170, 29.2311] | 0.9693 | 0.8717 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-elbow-wrist | side | 1099 | 13.2230 | 18.9102 | -0.9450 | [-37.9795, 36.0895] | 0.9433 | 0.8396 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-ankle | back | 6 | 12.9633 | 17.9039 | 10.7767 | [-19.9206, 41.4739] | 1.0000 | 0.0050 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-ankle | front | 30 | 13.9053 | 19.7335 | 5.0667 | [-32.9535, 43.0868] | 0.8333 | 0.0012 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-ankle | side | 512 | 7.6872 | 12.5468 | 3.9641 | [-19.3908, 27.3191] | 0.9412 | 0.0246 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-knee | back | 343 | 7.3849 | 11.4922 | 3.1204 | [-18.5898, 24.8305] | 0.9971 | 0.8182 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-knee | front | 416 | 7.3484 | 10.5000 | 2.6884 | [-17.2295, 22.6063] | 0.9391 | 0.7352 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | angle:shoulder-hip-knee | side | 703 | 8.1855 | 10.8155 | 1.4398 | [-19.5848, 22.4644] | 0.9048 | 0.9245 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:hip-knee-ankle | back | 12 | 27.5658 | 35.4596 | -2.7875 | [-75.1541, 69.5791] | 0.2264 | 0.3599 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:hip-knee-ankle | front | 38 | 22.2942 | 30.4131 | -7.6721 | [-66.1282, 50.7840] | 0.1538 | 0.1945 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:hip-knee-ankle | side | 178 | 31.2650 | 42.2539 | 15.8988 | [-61.0490, 92.8467] | 0.1707 | 0.1088 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:shoulder-elbow-wrist | back | 66 | 25.7814 | 44.9111 | 1.5641 | [-87.0824, 90.2106] | 0.2150 | 0.3221 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:shoulder-elbow-wrist | front | 75 | 35.8004 | 48.1145 | 6.9143 | [-87.0398, 100.8683] | 0.1278 | 0.0991 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:shoulder-elbow-wrist | side | 70 | 40.1783 | 56.4341 | 9.2271 | [-100.6832, 119.1374] | 0.0601 | 0.0768 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:shoulder-hip-ankle | back | 0 | - | - | - | - | 0.0000 | - | true |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:shoulder-hip-ankle | front | 0 | - | - | - | - | 0.0000 | - | true |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:shoulder-hip-ankle | side | 8 | 32.9025 | 38.1191 | 1.6600 | [-78.1363, 81.4563] | 0.0147 | 0.0528 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:shoulder-hip-knee | back | 88 | 14.9136 | 21.0704 | -4.0589 | [-44.8156, 36.6978] | 0.2558 | 0.5315 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:shoulder-hip-knee | front | 75 | 12.1937 | 17.5455 | -4.4905 | [-37.9582, 28.9772] | 0.1693 | 0.1853 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | angle:shoulder-hip-knee | side | 132 | 22.5130 | 31.4481 | 5.8116 | [-54.9957, 66.6189] | 0.1699 | 0.2775 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:hip-knee-ankle | back | 7 | 32.8700 | 45.5589 | 11.5529 | [-81.7448, 104.8505] | 0.1321 | 0.0258 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:hip-knee-ankle | front | 98 | 14.8390 | 19.4374 | 3.4992 | [-34.1684, 41.1668] | 0.3968 | 0.4006 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:hip-knee-ankle | side | 221 | 27.0968 | 35.8319 | 13.8710 | [-51.0308, 78.7729] | 0.2119 | 0.1810 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:shoulder-elbow-wrist | back | 108 | 28.8567 | 43.9209 | 8.0481 | [-76.9737, 93.0700] | 0.3518 | 0.3055 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:shoulder-elbow-wrist | front | 146 | 25.4229 | 37.7593 | 11.0413 | [-59.9759, 82.0585] | 0.2487 | 0.4747 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:shoulder-elbow-wrist | side | 83 | 35.5964 | 47.5856 | 2.3896 | [-91.3266, 96.1059] | 0.0712 | 0.2191 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:shoulder-hip-ankle | back | 0 | - | - | - | - | 0.0000 | - | true |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:shoulder-hip-ankle | front | 1 | - | - | - | - | 0.0278 | - | true |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:shoulder-hip-ankle | side | 21 | 11.1490 | 15.4713 | -1.8633 | [-32.7098, 28.9831] | 0.0386 | 0.0010 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:shoulder-hip-knee | back | 124 | 12.8832 | 19.5807 | -1.8498 | [-40.2114, 36.5117] | 0.3605 | 0.3495 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:shoulder-hip-knee | front | 193 | 9.6387 | 13.4363 | -0.6254 | [-27.0004, 25.7496] | 0.4357 | 0.2933 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | angle:shoulder-hip-knee | side | 188 | 22.2801 | 30.1344 | 5.9337 | [-52.1279, 63.9954] | 0.2420 | 0.2862 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:hip-knee-ankle | back | 38 | 14.2089 | 16.9288 | -0.5500 | [-34.1580, 33.0580] | 0.7170 | 0.8465 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:hip-knee-ankle | front | 141 | 11.5574 | 16.2155 | 4.4496 | [-26.2219, 35.1210] | 0.5709 | 0.6788 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:hip-knee-ankle | side | 424 | 10.5466 | 15.8745 | -1.2319 | [-32.2887, 29.8249] | 0.4065 | 0.8119 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:shoulder-elbow-wrist | back | 195 | 27.8845 | 44.0407 | 12.2062 | [-70.9454, 95.3577] | 0.6352 | 0.2782 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:shoulder-elbow-wrist | front | 377 | 23.3977 | 34.5786 | 1.4999 | [-66.3004, 69.3001] | 0.6422 | 0.4513 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:shoulder-elbow-wrist | side | 777 | 19.3869 | 28.4867 | -2.1725 | [-57.8796, 53.5346] | 0.6670 | 0.6043 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:shoulder-hip-ankle | back | 0 | - | - | - | - | 0.0000 | - | true |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:shoulder-hip-ankle | front | 17 | 14.3200 | 20.5951 | -9.3400 | [-46.4239, 27.7439] | 0.4722 | 0.0009 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:shoulder-hip-ankle | side | 390 | 8.4363 | 16.1422 | 2.5481 | [-28.7342, 33.8303] | 0.7169 | 0.0156 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:shoulder-hip-knee | back | 228 | 8.2740 | 12.5718 | 0.4918 | [-24.1841, 25.1678] | 0.6628 | 0.7696 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:shoulder-hip-knee | front | 222 | 7.5838 | 10.3022 | -0.4470 | [-20.6658, 19.7718] | 0.5011 | 0.7075 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | angle:shoulder-hip-knee | side | 333 | 10.8330 | 16.9964 | 2.8586 | [-30.0291, 35.7463] | 0.4286 | 0.8108 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:hip-knee-ankle | back | 53 | 14.3083 | 21.6214 | 5.8842 | [-35.2845, 47.0528] | 1.0000 | 0.7629 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:hip-knee-ankle | front | 230 | 9.5828 | 13.1798 | 3.8983 | [-20.8319, 28.6286] | 0.9312 | 0.8080 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:hip-knee-ankle | side | 903 | 9.3675 | 14.3997 | 1.6179 | [-26.4423, 29.6782] | 0.8658 | 0.8546 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:shoulder-elbow-wrist | back | 291 | 9.5472 | 13.7441 | 0.3781 | [-26.5964, 27.3527] | 0.9479 | 0.9112 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:shoulder-elbow-wrist | front | 494 | 12.6534 | 19.5486 | -1.8635 | [-40.0430, 36.3159] | 0.8416 | 0.8191 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:shoulder-elbow-wrist | side | 915 | 15.6160 | 22.6269 | -2.9311 | [-46.9302, 41.0680] | 0.7854 | 0.7717 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:shoulder-hip-ankle | back | 3 | 18.5733 | 21.9198 | 18.5733 | [-9.3705, 46.5171] | 0.5000 | 0.0218 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:shoulder-hip-ankle | front | 25 | 10.2328 | 14.6593 | 4.8408 | [-22.8388, 32.5204] | 0.6944 | 0.0135 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:shoulder-hip-ankle | side | 320 | 7.6323 | 10.3319 | 2.6458 | [-16.9600, 22.2517] | 0.5882 | 0.0018 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:shoulder-hip-knee | back | 333 | 7.6747 | 11.7485 | 3.8200 | [-17.9885, 25.6286] | 0.9680 | 0.8245 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:shoulder-hip-knee | front | 409 | 7.0980 | 9.8180 | 2.3858 | [-16.3034, 21.0751] | 0.9233 | 0.7781 | false |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | angle:shoulder-hip-knee | side | 674 | 8.4069 | 11.3284 | 1.8922 | [-20.0159, 23.8002] | 0.8674 | 0.9155 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | back | 53 | 10.9321 | 16.1196 | 3.4962 | [-27.6412, 34.6337] | 1.0000 | 0.8679 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | front | 242 | 12.3130 | 17.7096 | 5.6258 | [-27.3552, 38.6069] | 0.9798 | 0.6758 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | side | 926 | 10.5024 | 14.4306 | 5.0525 | [-21.4555, 31.5606] | 0.8878 | 0.8761 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | back | 307 | 19.5228 | 29.6081 | 13.5436 | [-38.1453, 65.2324] | 1.0000 | 0.6983 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | front | 515 | 22.0332 | 34.5720 | 2.9809 | [-64.5935, 70.5554] | 0.8773 | 0.5135 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | side | 839 | 29.3286 | 45.2803 | -4.8387 | [-93.1325, 83.4550] | 0.7202 | 0.2758 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | back | 6 | 9.1800 | 11.1474 | 7.2433 | [-10.9496, 25.4363] | 1.0000 | 0.0086 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | front | 19 | 23.0916 | 37.2375 | -20.8000 | [-82.9970, 41.3970] | 0.5278 | 0.1228 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | side | 367 | 11.0678 | 17.5721 | -2.3160 | [-36.5035, 31.8715] | 0.6746 | 0.0061 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | back | 339 | 7.4449 | 11.6621 | -0.8681 | [-23.6960, 21.9599] | 0.9855 | 0.8315 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | front | 407 | 10.0189 | 16.6410 | -4.9368 | [-36.1232, 26.2495] | 0.9187 | 0.6145 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | side | 691 | 9.5069 | 12.9666 | 3.7516 | [-20.5935, 28.0967] | 0.8893 | 0.8960 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:hip-knee-ankle | back | 21 | 15.6886 | 22.3662 | 10.7362 | [-28.6706, 50.1429] | 0.3962 | 0.8199 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:hip-knee-ankle | front | 117 | 16.0997 | 24.6642 | -0.7460 | [-49.2734, 47.7815] | 0.4737 | 0.4103 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:hip-knee-ankle | side | 255 | 27.8618 | 39.4349 | 20.3484 | [-45.9897, 86.6864] | 0.2445 | 0.3420 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-elbow-wrist | back | 131 | 45.1924 | 63.3360 | 9.5094 | [-113.6931, 132.7119] | 0.4267 | 0.0486 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-elbow-wrist | front | 187 | 46.1736 | 62.7159 | 4.8470 | [-118.0376, 127.7315] | 0.3186 | 0.0718 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-elbow-wrist | side | 178 | 51.3101 | 65.5425 | -8.0279 | [-135.8836, 119.8279] | 0.1528 | 0.0070 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-ankle | back | 4 | 10.1325 | 12.1107 | 8.0325 | [-12.4803, 28.5453] | 0.6667 | 0.1711 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-ankle | front | 2 | - | - | - | - | 0.0556 | - | true |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-ankle | side | 48 | 15.6646 | 28.2227 | -11.1329 | [-62.5018, 40.2360] | 0.0882 | 0.0200 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-knee | back | 163 | 9.6365 | 15.0231 | -0.7556 | [-30.2543, 28.7430] | 0.4738 | 0.6952 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-knee | front | 240 | 13.0738 | 21.3817 | -4.8636 | [-45.7585, 36.0313] | 0.5418 | 0.3664 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | angle:shoulder-hip-knee | side | 220 | 24.0952 | 34.2729 | 17.3890 | [-40.6297, 75.4076] | 0.2831 | 0.3527 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:hip-knee-ankle | back | 24 | 15.8892 | 22.0674 | 8.3433 | [-32.5595, 49.2462] | 0.4528 | 0.7566 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:hip-knee-ankle | front | 184 | 16.5747 | 23.6261 | 9.3415 | [-33.3084, 51.9914] | 0.7449 | 0.3474 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:hip-knee-ankle | side | 315 | 29.5557 | 43.4232 | 18.0441 | [-59.4927, 95.5808] | 0.3020 | 0.2709 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-elbow-wrist | back | 188 | 56.3341 | 72.6087 | 6.1951 | [-135.9777, 148.3678] | 0.6124 | 0.0007 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-elbow-wrist | front | 325 | 47.4966 | 63.5115 | -5.5123 | [-129.7164, 118.6917] | 0.5537 | 0.0458 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-elbow-wrist | side | 323 | 56.7540 | 71.2811 | -15.8536 | [-152.2766, 120.5695] | 0.2773 | 0.0001 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-ankle | back | 4 | 9.9150 | 12.1911 | 8.1650 | [-12.3237, 28.6537] | 0.6667 | 0.6454 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-ankle | front | 4 | 19.9675 | 23.2330 | -19.9675 | [-46.8487, 6.9137] | 0.1111 | 0.9424 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-ankle | side | 120 | 17.5404 | 30.2797 | -10.0198 | [-66.2592, 46.2197] | 0.2206 | 0.0012 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-knee | back | 214 | 10.2129 | 18.1047 | -0.2534 | [-35.8182, 35.3115] | 0.6221 | 0.5655 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-knee | front | 307 | 10.8539 | 18.4850 | -2.1363 | [-38.1828, 33.9102] | 0.6930 | 0.4115 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | angle:shoulder-hip-knee | side | 261 | 24.9893 | 39.1452 | 7.7022 | [-67.6671, 83.0716] | 0.3359 | 0.2366 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:hip-knee-ankle | back | 51 | 12.2453 | 19.8605 | 1.0908 | [-38.1637, 40.3453] | 0.9623 | 0.7939 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:hip-knee-ankle | front | 212 | 15.0937 | 22.1235 | 7.6158 | [-33.1925, 48.4240] | 0.8583 | 0.4099 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:hip-knee-ankle | side | 684 | 15.8307 | 23.9825 | 9.6772 | [-33.3634, 52.7178] | 0.6558 | 0.7056 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-elbow-wrist | back | 267 | 49.2596 | 64.5776 | 8.4667 | [-117.2483, 134.1818] | 0.8697 | 0.0173 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-elbow-wrist | front | 432 | 45.7940 | 61.4440 | -8.0656 | [-127.5923, 111.4611] | 0.7359 | 0.0513 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-elbow-wrist | side | 528 | 41.8448 | 57.0637 | -2.3451 | [-114.2013, 109.5112] | 0.4532 | 0.0424 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-ankle | back | 6 | 14.9533 | 17.9939 | 7.5433 | [-27.5321, 42.6187] | 1.0000 | 0.7023 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-ankle | front | 11 | 39.2936 | 44.7508 | -34.7391 | [-92.7304, 23.2522] | 0.3056 | 0.0158 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-ankle | side | 253 | 21.9691 | 34.0100 | -14.0613 | [-74.8772, 46.7546] | 0.4651 | 0.0003 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-knee | back | 299 | 8.4898 | 12.3149 | -0.4055 | [-24.5702, 23.7591] | 0.8692 | 0.7989 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-knee | front | 334 | 10.7665 | 16.5802 | -1.2518 | [-33.7049, 31.2013] | 0.7540 | 0.4335 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | angle:shoulder-hip-knee | side | 516 | 14.5895 | 22.5264 | 8.0008 | [-33.3123, 49.3139] | 0.6641 | 0.7123 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:hip-knee-ankle | back | 52 | 10.5198 | 18.4334 | 2.9225 | [-33.0980, 38.9430] | 0.9811 | 0.8222 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:hip-knee-ankle | front | 240 | 12.0768 | 20.3628 | -2.6994 | [-42.3409, 36.9421] | 0.9717 | 0.6649 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:hip-knee-ankle | side | 801 | 13.8064 | 21.3911 | 8.3271 | [-30.3164, 46.9706] | 0.7680 | 0.7550 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-elbow-wrist | back | 299 | 18.7785 | 30.3926 | 11.6055 | [-43.5423, 66.7532] | 0.9739 | 0.6542 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-elbow-wrist | front | 452 | 19.3885 | 29.6742 | 5.3371 | [-51.9393, 62.6135] | 0.7700 | 0.6235 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-elbow-wrist | side | 582 | 26.3353 | 41.2116 | 1.5533 | [-79.2335, 82.3401] | 0.4996 | 0.3701 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-ankle | back | 6 | 8.7067 | 11.3631 | 8.3733 | [-8.1197, 24.8663] | 1.0000 | 0.1462 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-ankle | front | 7 | 14.3843 | 17.7162 | -14.3843 | [-36.2787, 7.5101] | 0.1944 | 0.6418 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-ankle | side | 143 | 26.0869 | 42.3136 | -15.7540 | [-92.9966, 61.4887] | 0.2629 | 0.0074 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-knee | back | 339 | 7.6160 | 10.8008 | -2.6426 | [-23.1991, 17.9139] | 0.9855 | 0.8619 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-knee | front | 416 | 11.6702 | 18.1846 | -8.0398 | [-40.0474, 23.9678] | 0.9391 | 0.6534 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | angle:shoulder-hip-knee | side | 628 | 12.2089 | 18.8020 | 7.2766 | [-26.7307, 41.2839] | 0.8082 | 0.7913 | false |

## Độ bền theo điều kiện

| model_id | protocol | condition | pck_torso@0.2 | pck_bbox@0.2 | nme_torso | detection_rate |
| --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | full_frame | clean | 0.9290 | 0.9674 | 0.0947 | 0.9871 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | full_frame | combined_gym | 0.0799 | 0.1200 | 0.8951 | 0.2320 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | full_frame | low_light | 0.1823 | 0.2455 | 0.4943 | 0.3124 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | full_frame | motion_blur | 0.4874 | 0.5603 | 0.3147 | 0.6322 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | full_frame | occlusion | 0.8382 | 0.8800 | 0.1338 | 0.9132 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | clean | 0.7954 | 0.8584 | 0.3304 | 0.9837 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | combined_gym | 0.1827 | 0.3036 | 1.1770 | 0.6216 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | low_light | 0.3161 | 0.4216 | 0.7483 | 0.7140 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | motion_blur | 0.5041 | 0.6290 | 0.6225 | 0.8912 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | occlusion | 0.6389 | 0.7121 | 0.6096 | 0.9675 |

## Độ trễ suy luận

| model_id | condition | protocol | p50 | p95 | mean | n | warmup_excluded |
| --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | clean | full_frame | 12.4836 | 17.7943 | 13.1815 | 6119 | 10 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | combined_gym | full_frame | 12.4880 | 18.0000 | 13.1371 | 6119 | 10 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | low_light | full_frame | 12.9623 | 18.5938 | 13.6272 | 6119 | 10 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | motion_blur | full_frame | 12.7158 | 18.1885 | 13.3243 | 6119 | 10 |
| yolov8n-pose-ft@8.2.0+14a52ba08c6d | occlusion | full_frame | 12.7214 | 18.3337 | 13.4096 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | full_frame | 12.5488 | 17.6541 | 13.2620 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | combined_gym | full_frame | 13.1534 | 19.0072 | 13.7915 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | low_light | full_frame | 13.2958 | 19.4909 | 14.0042 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | motion_blur | full_frame | 12.9507 | 19.0294 | 13.6673 | 6119 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | occlusion | full_frame | 12.6178 | 17.7167 | 13.2990 | 6119 | 10 |

## Biểu đồ

- `bland-altman-angle_hip-knee-ankle.png`
- `bland-altman-angle_shoulder-elbow-wrist.png`
- `bland-altman-angle_shoulder-hip-ankle.png`
- `bland-altman-angle_shoulder-hip-knee.png`
- `pck-curve.png`

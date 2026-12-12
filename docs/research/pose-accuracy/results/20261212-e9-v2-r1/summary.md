# Báo cáo đánh giá độ chính xác khớp

## Độ chính xác khớp (PCK / PDJ / NME)

| model_id | dataset | split | condition | protocol | detection_rate | pck_torso@0.05 | pck_torso@0.1 | pck_torso@0.2 | pck_bbox@0.2 | pck_fliptol@0.2 | pdj | nme_torso |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | coco_val2017 | val | clean | gt_crop | 0.9937 | 0.2523 | 0.5489 | 0.7933 | 0.9109 | 0.8013 | 0.7082 | 0.2062 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | penn_action | test | clean | full_frame | 0.9941 | 0.5227 | 0.8007 | 0.9351 | 0.9628 | 0.9397 | 0.7620 | 0.1402 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | coco_val2017 | val | clean | gt_crop | 0.9937 | 0.3109 | 0.6205 | 0.8419 | 0.9299 | 0.8469 | 0.7516 | 0.1769 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | penn_action | test | clean | full_frame | 0.9836 | 0.3250 | 0.5836 | 0.7916 | 0.8539 | 0.8002 | 0.6351 | 0.3356 |

## Sai số góc theo phép đo

| model_id | condition | measurement | view | n | mae | rmse | bias | loa | coverage | r2 | insufficient |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:hip-knee-ankle | back | 106 | 10.8493 | 15.2300 | -2.8641 | [-32.3215, 26.5934] | 1.0000 | 0.8698 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:hip-knee-ankle | front | 468 | 9.5342 | 13.5655 | 3.7092 | [-21.8932, 29.3116] | 0.9669 | 0.7832 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:hip-knee-ankle | side | 1949 | 7.9021 | 11.6881 | -2.2880 | [-24.7591, 20.1832] | 0.9517 | 0.9024 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-elbow-wrist | back | 587 | 14.7473 | 28.4066 | 6.1863 | [-48.2006, 60.5732] | 0.9882 | 0.6676 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-elbow-wrist | front | 1112 | 10.5454 | 14.8690 | -0.3593 | [-29.5072, 28.7885] | 0.9832 | 0.8941 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-elbow-wrist | side | 2169 | 11.3910 | 16.2789 | -0.5306 | [-32.4276, 31.3664] | 0.9593 | 0.8783 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-ankle | back | 9 | 29.3633 | 40.9078 | -6.3967 | [-90.3936, 77.6002] | 0.7500 | 0.0950 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-ankle | front | 65 | 13.9798 | 22.2970 | -6.4755 | [-48.6195, 35.6685] | 0.9286 | 0.0775 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-ankle | side | 987 | 6.7423 | 9.4475 | 3.3015 | [-14.0570, 20.6600] | 0.9436 | 0.1272 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-knee | back | 670 | 7.0794 | 10.0150 | -0.3361 | [-19.9690, 19.2969] | 0.9941 | 0.8613 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-knee | front | 797 | 7.4734 | 10.5141 | 3.6198 | [-15.7401, 22.9797] | 0.9203 | 0.7222 | false |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | angle:shoulder-hip-knee | side | 1412 | 8.0888 | 10.4112 | 0.4483 | [-19.9460, 20.8426] | 0.9235 | 0.9252 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | back | 106 | 10.9975 | 16.7439 | 2.4143 | [-30.2151, 35.0437] | 1.0000 | 0.8561 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | front | 474 | 12.7584 | 18.1284 | 6.0746 | [-27.4383, 39.5875] | 0.9793 | 0.6574 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:hip-knee-ankle | side | 1816 | 11.4226 | 17.1062 | 6.0145 | [-25.3816, 37.4105] | 0.8867 | 0.8282 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | back | 593 | 20.3931 | 30.9465 | 14.9939 | [-38.1110, 68.0989] | 0.9983 | 0.6767 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | front | 995 | 21.3802 | 33.1219 | 3.7085 | [-60.8348, 68.2518] | 0.8798 | 0.5425 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-elbow-wrist | side | 1602 | 28.8865 | 44.4787 | -3.7473 | [-90.6427, 83.1480] | 0.7085 | 0.2789 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | back | 12 | 8.9883 | 11.1501 | 6.7000 | [-11.5455, 24.9455] | 1.0000 | 0.0244 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | front | 37 | 25.0224 | 38.7576 | -21.1159 | [-85.6952, 43.4633] | 0.5286 | 0.0882 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-ankle | side | 707 | 11.1394 | 17.8650 | -2.3353 | [-37.0748, 32.4042] | 0.6759 | 0.0026 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | back | 666 | 7.3857 | 11.2936 | -1.0945 | [-23.1424, 20.9533] | 0.9881 | 0.8550 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | front | 799 | 9.9276 | 16.4002 | -4.4584 | [-35.4117, 26.4949] | 0.9226 | 0.6140 | false |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | angle:shoulder-hip-knee | side | 1351 | 9.5089 | 12.9694 | 3.8908 | [-20.3674, 28.1490] | 0.8836 | 0.8953 | false |

## Độ bền theo điều kiện

| model_id | protocol | condition | pck_torso@0.2 | pck_bbox@0.2 | nme_torso | detection_rate |
| --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | full_frame | clean | 0.9351 | 0.9628 | 0.1402 | 0.9941 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | gt_crop | clean | 0.7933 | 0.9109 | 0.2062 | 0.9937 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | full_frame | clean | 0.7916 | 0.8539 | 0.3356 | 0.9836 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | gt_crop | clean | 0.8419 | 0.9299 | 0.1769 | 0.9937 |

## Độ trễ suy luận

| model_id | condition | protocol | p50 | p95 | mean | n | warmup_excluded |
| --- | --- | --- | --- | --- | --- | --- | --- |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | gt_crop | 13.1786 | 16.0670 | 14.0797 | 2380 | 10 |
| yolov8n-pose-ft-v2@8.2.0+876786ff3539 | clean | full_frame | 12.7405 | 15.4603 | 13.1185 | 11977 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | gt_crop | 13.4763 | 16.6838 | 14.3931 | 2380 | 10 |
| yolov8n-pose@8.2.0+c6fa93dd1ee4 | clean | full_frame | 12.6897 | 15.3453 | 13.0419 | 11977 | 10 |

## Biểu đồ

- `bland-altman-angle_hip-knee-ankle.png`
- `bland-altman-angle_shoulder-elbow-wrist.png`
- `bland-altman-angle_shoulder-hip-ankle.png`
- `bland-altman-angle_shoulder-hip-knee.png`
- `pck-curve.png`

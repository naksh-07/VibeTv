with open("app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt", "r", encoding="utf-8") as f:
    text = f.read()

# 1. Update getAudioTracks mapping
old_target = """                    // Layer 1.8: Dynamic Audio Track Normalization (Generic Edge SSoT, Zero hardcoded channel IDs)
                    val isSingleAudioFeed = currentTracks.groups.count { it.type == androidx.media3.common.C.TRACK_TYPE_AUDIO } <= 1 && currentChannel?.isSubtitled != true
                    val (normalizedLangCode, cleanTitle) = when {"""

new_replacement = """                    // Layer 1.8: Dynamic Audio Track Normalization (Generic Edge SSoT & Transponder Normalization)
                    val isSingleAudioFeed = currentTracks.groups.count { it.type == androidx.media3.common.C.TRACK_TYPE_AUDIO } <= 1 && currentChannel?.isSubtitled != true
                    val (normalizedLangCode, cleanTitle) = when {
                        // Broadpeak Inverted Transponder PID Normalization (ADR 012 / ADR 021)
                        // #506 Travelxp HD: upstream manifest 'hi' is English, 'en' is authentic Hindi
                        currentChannel?.id == 506 && rawLangCode == "en" -> Pair("hi", "Hindi (Original)")
                        currentChannel?.id == 506 && rawLangCode == "hi" -> Pair("eng", "English")
                        // #480 Sony BBC Earth HD: upstream manifest 'en' is Hindi, 'te' is English, 'hi' is Tamil, 'ta' is Telugu
                        currentChannel?.id == 480 && rawLangCode == "en" -> Pair("hi", "Hindi (Original)")
                        currentChannel?.id == 480 && rawLangCode == "te" -> Pair("eng", "English")
                        currentChannel?.id == 480 && rawLangCode == "hi" -> Pair("ta", "Tamil")
                        currentChannel?.id == 480 && rawLangCode == "ta" -> Pair("te", "Telugu")"""

assert old_target in text, "Could not find Layer 1.8 target in PlayerEngine.kt"
text = text.replace(old_target, new_replacement, 1)

# 2. In onTracksChanged, trigger autoSelectAudioTrackForChannel
old_layer_19 = """                                                .build()
                                            break
                                        }
                                    }
                                }
                            }
                        }
                    }
                }"""

new_layer_19 = """                                                .build()
                                            break
                                        }
                                    }
                                }
                            }
                        }
                    }
                    autoSelectAudioTrackForChannel(channel)
                }"""

assert old_layer_19 in text, "Could not find Layer 1.9 target in PlayerEngine.kt"
text = text.replace(old_layer_19, new_layer_19, 1)

with open("app/src/main/java/com/naksh/liteiptv/player/PlayerEngine.kt", "w", encoding="utf-8") as f:
    f.write(text)

print("Successfully patched PlayerEngine.kt with Broadpeak Transponder Normalization!")

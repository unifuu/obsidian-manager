#import <AppKit/AppKit.h>
#import <QuartzCore/QuartzCore.h>

static const NSInteger reminderAnimationIntervalSeconds = 15 * 60;

@interface Reminder : NSObject
@property(nonatomic, strong) NSPanel *panel;
@property(nonatomic, strong) NSTextField *clock;
@property(nonatomic, strong) NSTextField *expandedClock;
@property(nonatomic, strong) NSView *compactContent;
@property(nonatomic, strong) NSTimer *animationTimer;
@property(nonatomic) NSInteger lastAnimation;
@property(nonatomic, strong) NSTimer *timer;
@property(nonatomic) NSTimeInterval startedAt;
- (void)showTitle:(NSString *)title accent:(NSColor *)accent startedAt:(NSTimeInterval)startEpoch;
@end

@implementation Reminder
- (void)stop:(id)sender {
    if (sender) {
        fputs("stopped\n", stdout);
        fflush(stdout);
    }
    [self.timer invalidate];
    [self.animationTimer invalidate];
    [NSApp terminate:nil];
}

static CGFloat smoothTransition(CGFloat value) {
    CGFloat t = MIN(1.0, MAX(0.0, value));
    return t * t * (3.0 - 2.0 * t);
}

- (void)animateReminder {
    if (self.animationTimer || NSWorkspace.sharedWorkspace.accessibilityDisplayShouldReduceMotion) return;
    NSRect compact = self.panel.frame;
    CGFloat top = NSMaxY(compact);
    CGFloat side = NSWidth(compact);
    const NSTimeInterval expand = 1.0, collapse = 2.0;
    NSTimeInterval began = NSProcessInfo.processInfo.systemUptime;
    self.expandedClock.alphaValue = 0;
    self.expandedClock.hidden = NO;

    __weak Reminder *weakSelf = self;
    NSTimer *animation = [NSTimer timerWithTimeInterval:1.0 / 60.0 repeats:YES block:^(NSTimer *timer) {
        Reminder *reminder = weakSelf;
        if (!reminder) { [timer invalidate]; return; }
        NSTimeInterval elapsed = NSProcessInfo.processInfo.systemUptime - began;
        CGFloat progress = elapsed < expand ? smoothTransition(elapsed / expand)
            : 1.0 - smoothTransition((elapsed - expand) / collapse);
        CGFloat height = NSHeight(compact) + (side - NSHeight(compact)) * progress;
        [reminder.panel setFrame:NSMakeRect(NSMinX(compact), top - height, side, height) display:NO];
        reminder.panel.contentView.layer.cornerRadius = 16.0 + 8.0 * progress;
        reminder.compactContent.alphaValue = 1.0 - smoothTransition(progress / 0.35);
        reminder.expandedClock.alphaValue = smoothTransition((progress - 0.22) / 0.55);

        if (elapsed >= expand + collapse) {
            [timer invalidate];
            reminder.animationTimer = nil;
            [reminder.panel setFrame:compact display:NO];
            reminder.compactContent.alphaValue = 1;
            reminder.expandedClock.hidden = YES;
        }
    }];
    self.animationTimer = animation;
    [NSRunLoop.mainRunLoop addTimer:animation forMode:NSRunLoopCommonModes];
}

- (void)updateClock {
    NSInteger elapsed = (NSInteger)(NSProcessInfo.processInfo.systemUptime - self.startedAt);
    self.expandedClock.stringValue = [NSString stringWithFormat:@"%ld min", (long)(elapsed / 60)];
    NSInteger hours = elapsed / 3600;
    NSInteger minutes = (elapsed / 60) % 60;
    NSInteger seconds = elapsed % 60;
    if (hours) {
        self.clock.stringValue = [NSString stringWithFormat:@"%ldh %02ldm", (long)hours, (long)minutes];
    } else if (minutes) {
        self.clock.stringValue = [NSString stringWithFormat:@"%ld min", (long)minutes];
    } else {
        self.clock.stringValue = [NSString stringWithFormat:@"%ld sec", (long)seconds];
    }
    NSInteger interval = elapsed / reminderAnimationIntervalSeconds;
    if (interval > self.lastAnimation) {
        self.lastAnimation = interval;
        [self animateReminder];
    }
}

- (void)showTitle:(NSString *)title accent:(NSColor *)accent startedAt:(NSTimeInterval)startEpoch {
    NSScreen *screen = NSScreen.mainScreen;
    NSPoint mouse = NSEvent.mouseLocation;
    for (NSScreen *candidate in NSScreen.screens) {
        if (NSPointInRect(mouse, candidate.frame)) {
            screen = candidate;
            break;
        }
    }
    NSRect visible = screen.visibleFrame;
    const CGFloat inset = 12, width = 240, height = 44;
    NSRect frame = NSMakeRect(NSMinX(visible) + inset, NSMaxY(visible) - height - inset, width, height);
    self.panel = [[NSPanel alloc] initWithContentRect:frame
        styleMask:NSWindowStyleMaskBorderless | NSWindowStyleMaskNonactivatingPanel
        backing:NSBackingStoreBuffered defer:NO];
    self.panel.level = NSFloatingWindowLevel;
    self.panel.hidesOnDeactivate = NO;
    self.panel.becomesKeyOnlyIfNeeded = YES;
    self.panel.collectionBehavior = NSWindowCollectionBehaviorCanJoinAllSpaces | NSWindowCollectionBehaviorFullScreenAuxiliary;
    self.panel.opaque = NO;
    self.panel.backgroundColor = NSColor.clearColor;
    self.panel.hasShadow = YES;
    self.panel.title = @"Timeline Reminder";

    NSVisualEffectView *surface = [[NSVisualEffectView alloc] initWithFrame:NSMakeRect(0, 0, width, height)];
    surface.material = NSVisualEffectMaterialPopover;
    surface.blendingMode = NSVisualEffectBlendingModeBehindWindow;
    surface.state = NSVisualEffectStateActive;
    surface.wantsLayer = YES;
    surface.layer.cornerRadius = 16;
    surface.layer.borderWidth = 1;
    surface.layer.borderColor = [accent colorWithAlphaComponent:0.5].CGColor;
    surface.layer.masksToBounds = YES;
    self.panel.contentView = surface;

    NSView *tint = [[NSView alloc] initWithFrame:surface.bounds];
    tint.autoresizingMask = NSViewWidthSizable | NSViewHeightSizable;
    tint.wantsLayer = YES;
    tint.layer.backgroundColor = [accent colorWithAlphaComponent:0.13].CGColor;
    [surface addSubview:tint];

    self.compactContent = [[NSView alloc] initWithFrame:surface.bounds];
    self.compactContent.autoresizingMask = NSViewWidthSizable | NSViewMinYMargin;
    [surface addSubview:self.compactContent];

    self.expandedClock = [NSTextField labelWithString:@"0 min"];
    self.expandedClock.frame = NSMakeRect(8, (height - 60) / 2, width - 16, 60);
    self.expandedClock.autoresizingMask = NSViewWidthSizable | NSViewMinYMargin | NSViewMaxYMargin;
    self.expandedClock.alignment = NSTextAlignmentCenter;
    self.expandedClock.font = [NSFont monospacedDigitSystemFontOfSize:45 weight:NSFontWeightSemibold];
    self.expandedClock.textColor = NSColor.labelColor;
    self.expandedClock.hidden = YES;
    [surface addSubview:self.expandedClock];

    NSView *badge = [[NSView alloc] initWithFrame:NSMakeRect(144, 8, 65, 28)];
    badge.autoresizingMask = NSViewMinXMargin | NSViewMinYMargin;
    badge.wantsLayer = YES;
    badge.layer.cornerRadius = 14;
    badge.layer.backgroundColor = [accent colorWithAlphaComponent:0.23].CGColor;
    [self.compactContent addSubview:badge];
    NSTextField *label = [NSTextField labelWithString:title];
    label.frame = NSMakeRect(15, 12, 120, 20);
    label.autoresizingMask = NSViewWidthSizable | NSViewMinYMargin;
    label.font = [NSFont systemFontOfSize:13 weight:NSFontWeightMedium];
    label.textColor = NSColor.secondaryLabelColor;
    label.lineBreakMode = NSLineBreakByTruncatingTail;
    label.maximumNumberOfLines = 1;
    label.toolTip = title;
    [self.compactContent addSubview:label];

    self.clock = [NSTextField labelWithString:@"00:00"];
    self.clock.frame = NSMakeRect(146, 10, 61, 23);
    self.clock.autoresizingMask = NSViewMinXMargin | NSViewMinYMargin;
    self.clock.alignment = NSTextAlignmentCenter;
    self.clock.font = [NSFont monospacedDigitSystemFontOfSize:15 weight:NSFontWeightBold];
    self.clock.textColor = NSColor.labelColor;
    [self.clock setAccessibilityLabel:@"Elapsed time"];
    [self.compactContent addSubview:self.clock];

    NSImage *icon = [NSImage imageWithSystemSymbolName:@"xmark.circle" accessibilityDescription:@"Stop reminder"];
    NSButton *stop = [NSButton buttonWithImage:icon target:self action:@selector(stop:)];
    stop.frame = NSMakeRect(213, 10, 23, 24);
    stop.autoresizingMask = NSViewMinXMargin | NSViewMinYMargin;
    stop.bordered = NO;
    stop.toolTip = @"Stop reminder";
    [stop setAccessibilityLabel:@"Stop reminder"];
    [self.compactContent addSubview:stop];

    NSTimeInterval elapsed = startEpoch > 0 ? MAX(0.0, NSDate.date.timeIntervalSince1970 - startEpoch) : 0.0;
    self.startedAt = NSProcessInfo.processInfo.systemUptime - elapsed;
    self.lastAnimation = (NSInteger)(elapsed / reminderAnimationIntervalSeconds);
    [self updateClock];
    __weak Reminder *weakSelf = self;
    self.timer = [NSTimer scheduledTimerWithTimeInterval:0.25 repeats:YES block:^(NSTimer *timer) {
        [weakSelf updateClock];
    }];
    [self.panel orderFrontRegardless];
}
@end

static NSColor *reminderAccent(int argc, const char **argv) {
    if (argc < 2) return NSColor.controlAccentColor;
    NSString *hex = [NSString stringWithUTF8String:argv[1]];
    unsigned rgb;
    NSScanner *scanner = [NSScanner scannerWithString:hex ?: @""];
    if (hex.length != 6 || ![scanner scanHexInt:&rgb] || !scanner.isAtEnd) return NSColor.controlAccentColor;
    return [NSColor colorWithSRGBRed:((rgb >> 16) & 255) / 255.0
        green:((rgb >> 8) & 255) / 255.0 blue:(rgb & 255) / 255.0 alpha:1];
}

int main(int argc, const char **argv) {
    @autoreleasepool {
        // The pipe stays open for the life of the plugin, so a closed or crashed host also closes the panel.
        char input[2048];
        if (!fgets(input, sizeof input, stdin)) return 2;
        NSString *title = [[NSString stringWithUTF8String:input]
            stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet];
        if (title.length == 0) return 2;

        [NSApplication sharedApplication];
        [NSApp setActivationPolicy:NSApplicationActivationPolicyAccessory];
        Reminder *reminder = [Reminder new];
        NSColor *accent = reminderAccent(argc, argv);
        NSTimeInterval startEpoch = argc >= 3 ? [@(argv[2]) doubleValue] : 0.0;
        if (!isfinite(startEpoch)) startEpoch = 0.0;
        NSTimeInterval validStart = startEpoch;
        dispatch_async(dispatch_get_global_queue(QOS_CLASS_UTILITY, 0), ^{
            while (fgetc(stdin) != EOF) {}
            dispatch_async(dispatch_get_main_queue(), ^{ [reminder stop:nil]; });
        });
        dispatch_async(dispatch_get_main_queue(), ^{ [reminder showTitle:title accent:accent startedAt:validStart]; });
        [NSApp run];
    }
    return 0;
}

#import <AppKit/AppKit.h>
#import <EventKit/EventKit.h>

static void reply(NSDictionary *value) {
    NSData *json = [NSJSONSerialization dataWithJSONObject:value options:0 error:nil];
    [[NSFileHandle fileHandleWithStandardOutput] writeData:json];
    exit(0);
}

int main(int argc, const char **argv) {
    @autoreleasepool {
        if (argc != 4) return 2;
        double start = atof(argv[1]), end = atof(argv[2]);
        if (!isfinite(start) || !isfinite(end) || end <= start || end - start > 27 * 3600) return 2;
        [NSApplication sharedApplication];
        EKEventStore *store = [[EKEventStore alloc] init];
        void (^fetch)(void) = ^{
            NSDate *from = [NSDate dateWithTimeIntervalSince1970:start];
            NSDate *until = [NSDate dateWithTimeIntervalSince1970:end];
            NSPredicate *range = [store predicateForEventsWithStartDate:from endDate:until calendars:nil];
            NSMutableArray *rows = [NSMutableArray array];
            for (EKEvent *event in [store eventsMatchingPredicate:range]) {
                if (event.status == EKEventStatusCanceled || [event.startDate compare:until] != NSOrderedAscending) continue;
                [rows addObject:@{@"title": event.title ?: @"Untitled event", @"calendar": event.calendar.title ?: @"Calendar",
                                  @"start": @(event.startDate.timeIntervalSince1970 * 1000), @"end": @(event.endDate.timeIntervalSince1970 * 1000),
                                  @"allDay": @(event.allDay)}];
            }
            reply(@{@"events": rows});
        };
        EKAuthorizationStatus status = [EKEventStore authorizationStatusForEntityType:EKEntityTypeEvent];
        BOOL allowed;
        if (@available(macOS 14, *)) allowed = status == EKAuthorizationStatusFullAccess;
        else allowed = status == EKAuthorizationStatusAuthorized;
        if (allowed) fetch();
        if (strcmp(argv[3], "connect") != 0 || status == EKAuthorizationStatusDenied || status == EKAuthorizationStatusRestricted)
            reply(@{@"error": @"permission"});
        void (^completion)(BOOL, NSError *) = ^(BOOL granted, NSError *error) {
            dispatch_async(dispatch_get_main_queue(), ^{
                if (!granted) reply(@{@"error": @"permission"});
                fetch();
            });
        };
        if (@available(macOS 14, *)) [store requestFullAccessToEventsWithCompletion:completion];
        else [store requestAccessToEntityType:EKEntityTypeEvent completion:completion];
        [NSApp run];
    }
    return 0;
}
